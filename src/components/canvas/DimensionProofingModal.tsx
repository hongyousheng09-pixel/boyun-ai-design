import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Ruler,
  LayoutGrid,
  Image as ImageIcon,
  Layers,
  Download,
  FileCode2,
  Plus,
  Trash2,
  ClipboardList,
  Sparkles,
  Check,
  Loader2,
  Move,
  RotateCcw,
  ZoomIn,
  ZoomOut,
  Wand2,
} from 'lucide-react';
import type { CanvasNode, ProofingCardData } from './types';

export type ProofingSheetLayout = 'engineering_sheet' | 'single_detail' | 'flat_craft';
export type ViewRenderStyle = 'original' | 'clean_white';

export interface ExtraCalloutPin {
  id: string;
  label: string;
  /** Target point inside SVG drawing space (0-100%) */
  ax: number;
  ay: number;
  /** Text pill anchor inside SVG drawing space (0-100%) */
  tx: number;
  ty: number;
}

export interface DimensionSpecPayload {
  length: number;
  width: number;
  height: number;
  unit: 'mm' | 'cm';
  tolerance: string;
  materialNote: string;
  craftNote: string;
  colorNote: string;
  shrinkageNote: string;
  layout: ProofingSheetLayout;
  summaryText: string;
}

interface DimensionProofingModalProps {
  sourceNode: CanvasNode;
  allImageNodes: CanvasNode[];
  existingProofing?: ProofingCardData;
  dnaColors?: { name: string; hex: string }[];
  taskTitle: string;
  museum: string;
  designerName: string;
  defaultMaterials: string;
  onClose: () => void;
  onApplyToCanvas: (dataUrl: string, title: string, spec: DimensionSpecPayload) => Promise<void> | void;
  onGenerateProofingSpec: (spec: DimensionSpecPayload) => void;
  onGenerateAiByDimensions?: (spec: DimensionSpecPayload, targetKind: 'multiview' | 'lineart') => void;
}

const PRODUCT_PRESETS: {
  label: string;
  layout: ProofingSheetLayout;
  L: number;
  W: number;
  H: number;
  unit: 'mm' | 'cm';
  tolerance: string;
  shrinkage: string;
  prefixL: string;
  prefixW: string;
  prefixH: string;
  pins: string[];
}[] = [
  {
    label: '香炉/立式摆件',
    layout: 'engineering_sheet',
    L: 110,
    W: 110,
    H: 185,
    unit: 'mm',
    tolerance: '±0.5 mm',
    shrinkage: '陶瓷/铸铜烧制收缩按实测复核，壁厚 3.5~5mm',
    prefixL: '最大外径',
    prefixW: '进深',
    prefixH: '通高',
    pins: ['盖高 68mm', '口径 Ø72mm', '底座 Ø110mm'],
  },
  {
    label: '茶器/盖碗套组',
    layout: 'engineering_sheet',
    L: 96,
    W: 96,
    H: 88,
    unit: 'mm',
    tolerance: '±1.0 mm',
    shrinkage: '高温窑变收缩率约 12%，口沿圆润无毛刺',
    prefixL: '口径',
    prefixW: '进深',
    prefixH: '总高',
    pins: ['口沿厚 2.5mm', '圈足径 Ø48mm'],
  },
  {
    label: '金属/立体冰箱贴',
    layout: 'flat_craft',
    L: 65,
    W: 48,
    H: 3.8,
    unit: 'mm',
    tolerance: '±0.2 mm',
    shrinkage: '锌合金压铸边缘倒角去毛刺，背面配强磁软胶',
    prefixL: '总宽',
    prefixW: '总高',
    prefixH: '总厚',
    pins: ['金属基体 2.0mm', '软磁 1.0mm'],
  },
  {
    label: '胸针/轻奢配饰',
    layout: 'flat_craft',
    L: 42,
    W: 36,
    H: 2.6,
    unit: 'mm',
    tolerance: '±0.15 mm',
    shrinkage: '古法鎏金电镀厚度 ≥0.5μm，附蝴蝶扣别针',
    prefixL: '长',
    prefixW: '宽',
    prefixH: '厚',
    pins: ['镶嵌位 Ø4mm'],
  },
  {
    label: '三视图全幅标注',
    layout: 'single_detail',
    L: 160,
    W: 95,
    H: 140,
    unit: 'mm',
    tolerance: '±0.5 mm',
    shrinkage: '按 GB/T 1804-m 执行，首样封样确认',
    prefixL: '总长',
    prefixW: '总宽',
    prefixH: '总高',
    pins: [],
  },
];

// Standard A3 landscape engineering drawing sheet (1400 x 960 -> exported at 2x = 2800 x 1920)
const SVG_W = 1400;
const SVG_H = 960;
const PAD = 22;
const TOP_BAR_H = 44;
const BOT_BAR_H = 148;
const BODY_TOP = PAD + TOP_BAR_H;
const BODY_H = SVG_H - PAD * 2 - TOP_BAR_H - BOT_BAR_H;

function clampNum(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

function fmtDim(v: number, unit: 'mm' | 'cm'): string {
  const clean = Number.isInteger(v) ? String(v) : v.toFixed(1).replace(/\.0$/, '');
  return `${clean} ${unit}`;
}

interface ProcessedImageAssets {
  original: string;
  cleanWhite: string;
  isLightBg: boolean;
  tightBox: { x: number; y: number; w: number; h: number };
  naturalWidth: number;
  naturalHeight: number;
}

/**
 * Local zero-latency image analyzer:
 * 1. Computes a robust tight bounding box around the real artifact/product via row/column projection
 *    (ignores stray grain pixels & dark vignette corners!)
 * 2. Generates a clean-white background copy ONLY when the backdrop is genuinely uniform & light
 *    (never fakes ugly Sobel "Find Edges" fuzz as engineering lineart — real lineart always uses AI 白描线稿!)
 */
async function processArtifactImage(url: string): Promise<ProcessedImageAssets | null> {
  if (!url) return null;
  try {
    let dataUrl = url;
    if (!url.startsWith('data:')) {
      const resp = await fetch(url);
      const blob = await resp.blob();
      dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(String(reader.result || url));
        reader.onerror = () => reject(new Error('read failed'));
        reader.readAsDataURL(blob);
      });
    }

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => reject(new Error('img load failed'));
      im.src = dataUrl;
    });

    const maxSide = 720;
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const w = Math.max(64, Math.round(img.naturalWidth * scale));
    const h = Math.max(64, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, w, h);
    const src = ctx.getImageData(0, 0, w, h);
    const d = src.data;

    // Sample background color from the 4 border strips
    let bgR = 0;
    let bgG = 0;
    let bgB = 0;
    let bgCnt = 0;
    const margin = Math.max(4, Math.round(Math.min(w, h) * 0.03));
    const samplePx = (x: number, y: number) => {
      const i = (y * w + x) * 4;
      bgR += d[i];
      bgG += d[i + 1];
      bgB += d[i + 2];
      bgCnt++;
    };
    for (let y = 0; y < margin; y++) {
      for (let x = 0; x < w; x += 2) {
        samplePx(x, y);
        samplePx(x, h - 1 - y);
      }
    }
    for (let x = 0; x < margin; x++) {
      for (let y = 0; y < h; y += 2) {
        samplePx(x, y);
        samplePx(w - 1 - x, y);
      }
    }
    bgR /= Math.max(1, bgCnt);
    bgG /= Math.max(1, bgCnt);
    bgB /= Math.max(1, bgCnt);

    // Grayscale buffer for Sobel edge detection & tight bounding box
    const gray = new Float32Array(w * h);
    for (let i = 0, p = 0; i < d.length; i += 4, p++) {
      gray[p] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    }

    // Estimate background variance along edges to detect uniform studio vs textured photo
    let minX = w;
    let minY = h;
    let maxX = 0;
    let maxY = 0;
    const bgLum = 0.299 * bgR + 0.587 * bgG + 0.114 * bgB;
    const isLightBg = bgLum > 205;
    const distThreshold = isLightBg ? 28 : 42;

    const whiteCanvas = document.createElement('canvas');
    whiteCanvas.width = w;
    whiteCanvas.height = h;
    const wCtx = whiteCanvas.getContext('2d')!;
    const whiteImg = wCtx.createImageData(w, h);
    const wd = whiteImg.data;

    // BFS flood-fill from image border for clean-white background removal (only removes connected backdrop, never inner highlights!)
    const visited = new Uint8Array(w * h);
    const isBgMask = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let qHead = 0;
    let qTail = 0;
    const seedBg = (x: number, y: number) => {
      const idx = y * w + x;
      if (visited[idx]) return;
      visited[idx] = 1;
      const i = idx * 4;
      const dist = Math.hypot(d[i] - bgR, d[i + 1] - bgG, d[i + 2] - bgB);
      if (dist <= distThreshold * 1.45 || d[i + 3] < 25) {
        isBgMask[idx] = 1;
        queue[qTail++] = idx;
      }
    };
    for (let x = 0; x < w; x++) {
      seedBg(x, 0);
      seedBg(x, h - 1);
    }
    for (let y = 0; y < h; y++) {
      seedBg(0, y);
      seedBg(w - 1, y);
    }
    while (qHead < qTail) {
      const cur = queue[qHead++];
      const cx = cur % w;
      const cy = (cur - cx) / w;
      const ci = cur * 4;
      const cr = d[ci];
      const cg = d[ci + 1];
      const cb = d[ci + 2];
      const neighbors = [
        cx > 0 ? cur - 1 : -1,
        cx + 1 < w ? cur + 1 : -1,
        cy > 0 ? cur - w : -1,
        cy + 1 < h ? cur + w : -1,
      ];
      for (const nb of neighbors) {
        if (nb < 0 || visited[nb]) continue;
        visited[nb] = 1;
        const ni = nb * 4;
        const distGlobal = Math.hypot(d[ni] - bgR, d[ni + 1] - bgG, d[ni + 2] - bgB);
        const distLocal = Math.hypot(d[ni] - cr, d[ni + 1] - cg, d[ni + 2] - cb);
        if ((distGlobal <= distThreshold * 1.55 && distLocal <= 24) || d[ni + 3] < 25) {
          isBgMask[nb] = 1;
          queue[qTail++] = nb;
        }
      }
    }

    // Build cleanWhite (only for genuinely light backgrounds) + robust row/column edge-density projection for tight bbox
    const rowEnergy = new Float32Array(h);
    const colEnergy = new Float32Array(w);
    let fgPixels = 0;
    const skip = Math.max(4, Math.round(Math.min(w, h) * 0.035));

    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = y * w + x;
        const i = idx * 4;
        const bg = isBgMask[idx] === 1;
        if (bg) {
          wd[i] = 255;
          wd[i + 1] = 255;
          wd[i + 2] = 255;
          wd[i + 3] = 255;
        } else {
          wd[i] = d[i];
          wd[i + 1] = d[i + 1];
          wd[i + 2] = d[i + 2];
          wd[i + 3] = 255;
          fgPixels++;
        }

        if (x >= skip && x < w - skip && y >= skip && y < h - skip) {
          if (isLightBg) {
            if (!bg) {
              rowEnergy[y] += 1;
              colEnergy[x] += 1;
            }
          } else {
            const gx =
              -gray[idx - w - 1] +
              gray[idx - w + 1] -
              2 * gray[idx - 1] +
              2 * gray[idx + 1] -
              gray[idx + w - 1] +
              gray[idx + w + 1];
            const gy =
              -gray[idx - w - 1] -
              2 * gray[idx - w] -
              gray[idx - w + 1] +
              gray[idx + w - 1] +
              2 * gray[idx + w] +
              gray[idx + w + 1];
            const mag = Math.hypot(gx, gy);
            // Count only strong crisp artifact edges (ignore smooth studio gradient & faint grain)
            if (mag > 68) {
              rowEnergy[y] += 1;
              colEnergy[x] += 1;
            }
          }
        }
      }
    }

    // Require minimum edge count per row/column so isolated speckles never bloat the bounding box
    const minRowHits = isLightBg ? Math.max(2, Math.round(w * 0.008)) : Math.max(5, Math.round(w * 0.022));
    const minColHits = isLightBg ? Math.max(2, Math.round(h * 0.008)) : Math.max(5, Math.round(h * 0.022));
    minX = skip;
    maxX = w - skip;
    minY = skip;
    maxY = h - skip;
    while (minX < maxX && colEnergy[minX] < minColHits) minX++;
    while (maxX > minX && colEnergy[maxX] < minColHits) maxX--;
    while (minY < maxY && rowEnergy[minY] < minRowHits) minY++;
    while (maxY > minY && rowEnergy[maxY] < minRowHits) maxY--;

    // Small 1% outward breathing pad so dashed guide sits just outside the outline
    const padX = Math.round(w * 0.01);
    const padY = Math.round(h * 0.01);
    const fgRatio = fgPixels / (w * h);
    let tightBox = { x: 0.16, y: 0.08, w: 0.68, h: 0.84 };
    if (maxX > minX + w * 0.12 && maxY > minY + h * 0.12) {
      const fx = Math.max(0.02, (minX - padX) / w);
      const fy = Math.max(0.02, (minY - padY) / h);
      const fw = Math.min(0.96 - fx, (maxX - minX + padX * 2) / w);
      const fh = Math.min(0.96 - fy, (maxY - minY + padY * 2) / h);
      tightBox = { x: fx, y: fy, w: fw, h: fh };
    }

    if (isLightBg && fgRatio >= 0.03 && fgRatio <= 0.94) {
      wCtx.putImageData(whiteImg, 0, 0);
    } else {
      wCtx.drawImage(img, 0, 0, w, h);
    }

    return {
      original: dataUrl,
      cleanWhite: whiteCanvas.toDataURL('image/png'),
      isLightBg,
      tightBox,
      naturalWidth: img.naturalWidth || w,
      naturalHeight: img.naturalHeight || h,
    };
  } catch {
    return null;
  }
}

/** Compute exact rendered image rectangle inside a container box for preserveAspectRatio="xMidYMid meet" */
function computeMeetRect(
  frame: { x: number; y: number; w: number; h: number },
  natW: number,
  natH: number
) {
  const aspect = (natW || 1) / (natH || 1);
  const fAspect = frame.w / frame.h;
  if (aspect > fAspect) {
    const rw = frame.w;
    const rh = rw / aspect;
    return { x: frame.x, y: frame.y + (frame.h - rh) / 2, w: rw, h: rh };
  }
  const rh = frame.h;
  const rw = rh * aspect;
  return { x: frame.x + (frame.w - rw) / 2, y: frame.y, w: rw, h: rh };
}

/** GB/T-style engineering dashed dimension callout line with white halo & crisp label */
const SvgDimLine: React.FC<{
  p1: [number, number];
  p2: [number, number];
  extDir: [number, number];
  offset: number;
  label: string;
  strokeColor?: string;
  textColor?: string;
  bgFill?: string;
  fontSize?: number;
}> = ({
  p1,
  p2,
  extDir,
  offset,
  label,
  strokeColor = '#1E293B',
  textColor = '#0F172A',
  bgFill = '#FFFFFF',
  fontSize = 15.5,
}) => {
  const len = Math.hypot(extDir[0], extDir[1]) || 1;
  const ux = extDir[0] / len;
  const uy = extDir[1] / len;

  const gap = 5;
  const overshoot = 9;
  const e1s: [number, number] = [p1[0] + ux * gap, p1[1] + uy * gap];
  const e1e: [number, number] = [p1[0] + ux * (offset + overshoot), p1[1] + uy * (offset + overshoot)];
  const e2s: [number, number] = [p2[0] + ux * gap, p2[1] + uy * gap];
  const e2e: [number, number] = [p2[0] + ux * (offset + overshoot), p2[1] + uy * (offset + overshoot)];

  const d1: [number, number] = [p1[0] + ux * offset, p1[1] + uy * offset];
  const d2: [number, number] = [p2[0] + ux * offset, p2[1] + uy * offset];
  const mx = (d1[0] + d2[0]) / 2;
  const my = (d1[1] + d2[1]) / 2;

  const dx = d2[0] - d1[0];
  const dy = d2[1] - d1[1];
  const dLen = Math.hypot(dx, dy) || 1;
  const tx = dx / dLen;
  const ty = dy / dLen;
  const ah = 8.5;
  const aw = 3.4;
  const nx = -ty;
  const ny = tx;

  const pillW = Math.max(60, label.length * (fontSize * 0.72) + 18);
  const pillH = fontSize + 10;

  return (
    <g>
      {/* Subtle white halo behind extension lines so they stay sharp over dark artifact photos */}
      <line x1={e1s[0]} y1={e1s[1]} x2={e1e[0]} y2={e1e[1]} stroke={bgFill} strokeWidth={3} strokeOpacity={0.75} />
      <line x1={e2s[0]} y1={e2s[1]} x2={e2e[0]} y2={e2e[1]} stroke={bgFill} strokeWidth={3} strokeOpacity={0.75} />
      {/* Extension lines */}
      <line x1={e1s[0]} y1={e1s[1]} x2={e1e[0]} y2={e1e[1]} stroke={strokeColor} strokeWidth={1.25} />
      <line x1={e2s[0]} y1={e2s[1]} x2={e2e[0]} y2={e2e[1]} stroke={strokeColor} strokeWidth={1.25} />
      {/* Dashed dimension line */}
      <line
        x1={d1[0]}
        y1={d1[1]}
        x2={d2[0]}
        y2={d2[1]}
        stroke={strokeColor}
        strokeWidth={1.45}
        strokeDasharray="8 5"
      />
      {/* Arrowheads */}
      <polygon
        points={`${d1[0]},${d1[1]} ${d1[0] + tx * ah + nx * aw},${d1[1] + ty * ah + ny * aw} ${d1[0] + tx * ah - nx * aw},${d1[1] + ty * ah - ny * aw}`}
        fill={strokeColor}
        stroke="none"
      />
      <polygon
        points={`${d2[0]},${d2[1]} ${d2[0] - tx * ah + nx * aw},${d2[1] - ty * ah + ny * aw} ${d2[0] - tx * ah - nx * aw},${d2[1] - ty * ah - ny * aw}`}
        fill={strokeColor}
        stroke="none"
      />
      {/* Label background mask */}
      <rect
        x={mx - pillW / 2}
        y={my - pillH / 2}
        width={pillW}
        height={pillH}
        rx={3}
        fill={bgFill}
        stroke="none"
      />
      <text
        x={mx}
        y={my + fontSize * 0.35}
        textAnchor="middle"
        fill={textColor}
        stroke="none"
        fontSize={fontSize}
        fontWeight={700}
        fontFamily="'Noto Sans SC', 'Microsoft YaHei', sans-serif"
      >
        {label}
      </text>
    </g>
  );
};

export const DimensionProofingModal: React.FC<DimensionProofingModalProps> = ({
  sourceNode,
  allImageNodes,
  existingProofing,
  dnaColors = [],
  taskTitle,
  museum,
  designerName,
  defaultMaterials,
  onClose,
  onApplyToCanvas,
  onGenerateProofingSpec,
  onGenerateAiByDimensions,
}) => {
  // Automatically pick best auxiliary view from canvas (prefer multiview, then lineart, then artifact)
  const autoAuxNode = useMemo(() => {
    const others = allImageNodes.filter(
      (n) => n.imageUrl && !n.loading && n.badge !== '尺寸打样图' && n.badge !== '工程打样图'
    );
    return (
      others.find((n) => n.role === 'multiview' && n.id !== sourceNode.id) ||
      others.find((n) => n.role === 'lineart') ||
      others.find((n) => n.role === 'exploded') ||
      sourceNode
    );
  }, [allImageNodes, sourceNode]);

  const [layout, setLayout] = useState<ProofingSheetLayout>(
    sourceNode.role === 'multiview' ? 'single_detail' : 'engineering_sheet'
  );
  const [mainNodeId, setMainNodeId] = useState<string>(sourceNode.id);
  const [auxNodeId, setAuxNodeId] = useState<string>(autoAuxNode.id);
  const [mainStyle, setMainStyle] = useState<ViewRenderStyle>('original');
  const [auxStyle, setAuxStyle] = useState<ViewRenderStyle>('original');

  const [length, setLength] = useState<number>(110);
  const [width, setWidth] = useState<number>(110);
  const [height, setHeight] = useState<number>(185);
  const [unit, setUnit] = useState<'mm' | 'cm'>('mm');
  const [prefixL, setPrefixL] = useState<string>('最大外径');
  const [prefixW, setPrefixW] = useState<string>('进深/宽');
  const [prefixH, setPrefixH] = useState<string>('通高');
  const [tolerance, setTolerance] = useState<string>('±0.5 mm');
  const [materialNote, setMaterialNote] = useState<string>(
    existingProofing?.materialSpec || defaultMaterials || '高白瓷 / 失蜡铸铜，按馆藏主材质工艺标准执行'
  );
  const [craftNote, setCraftNote] = useState<string>(
    existingProofing?.surfaceCraft || '表面釉色/仿古做旧均匀细腻，描金纹样清晰无毛刺'
  );
  const [colorNote, setColorNote] = useState<string>(
    existingProofing?.colorStandard || '参照左侧主色卡及 Pantone Coated 实样核色（ΔE < 1.5）'
  );
  const [shrinkageNote, setShrinkageNote] = useState<string>(
    '按 GB/T 1804-m 执行，开模/烧制前须首样封样确认'
  );

  const [mainAssets, setMainAssets] = useState<ProcessedImageAssets | null>(null);
  const [auxAssets, setAuxAssets] = useState<ProcessedImageAssets | null>(null);
  const [processingImg, setProcessingImg] = useState<boolean>(false);

  // Tight bounding box around the actual product in main view (0..1 of image)
  const [mainBox, setMainBox] = useState<{ x: number; y: number; w: number; h: number }>({
    x: 0.14,
    y: 0.08,
    w: 0.72,
    h: 0.84,
  });

  // Custom local part callout pins (e.g. 口径 Ø72mm)
  const [extraPins, setExtraPins] = useState<ExtraCalloutPin[]>([
    { id: 'pin-init-1', label: '口径 / 顶部', ax: 27, ay: 34, tx: 10, ty: 28 },
    { id: 'pin-init-2', label: '底座 / 承盘', ax: 27, ay: 68, tx: 10, ty: 68 },
  ]);
  const [newPinText, setNewPinText] = useState<string>('');
  const [previewZoom, setPreviewZoom] = useState<number>(1);
  const [exporting, setExporting] = useState<boolean>(false);
  const [savedNotice, setSavedNotice] = useState<string>('');

  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<
    | {
        kind: 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'pin_target' | 'pin_text';
        pinId?: string;
        startClientX: number;
        startClientY: number;
        origBox: { x: number; y: number; w: number; h: number };
        origPin?: ExtraCalloutPin;
      }
    | null
  >(null);

  const selectableNodes = useMemo(
    () => allImageNodes.filter((n) => Boolean(n.imageUrl) && !n.loading && n.badge !== '尺寸打样图' && n.badge !== '工程打样图'),
    [allImageNodes]
  );
  const canvasLineartNode = useMemo(
    () => selectableNodes.find((n) => n.role === 'lineart') || null,
    [selectableNodes]
  );
  const canvasMultiviewNode = useMemo(
    () => selectableNodes.find((n) => n.role === 'multiview') || null,
    [selectableNodes]
  );

  const mainNode = selectableNodes.find((n) => n.id === mainNodeId) || sourceNode;
  const auxNode = selectableNodes.find((n) => n.id === auxNodeId) || autoAuxNode;

  // Process main artifact image -> auto tight bbox + clean white + CAD lineart
  useEffect(() => {
    if (!mainNode?.imageUrl) return;
    let cancelled = false;
    setProcessingImg(true);
    processArtifactImage(mainNode.imageUrl).then((res) => {
      if (cancelled) return;
      setProcessingImg(false);
      if (res) {
        setMainAssets(res);
        setMainBox(res.tightBox);
        // Auto-place 2 helpful default local pins relative to the real artifact bounding box if untouched
        setExtraPins((prev) =>
          prev.map((pin) => {
            if (pin.id === 'pin-init-1') {
              return { ...pin, ay: Math.round((res.tightBox.y + res.tightBox.h * 0.28) * 62 + 12) };
            }
            if (pin.id === 'pin-init-2') {
              return { ...pin, ay: Math.round((res.tightBox.y + res.tightBox.h * 0.88) * 62 + 12) };
            }
            return pin;
          })
        );
      }
    });
    return () => {
      cancelled = true;
    };
  }, [mainNode?.imageUrl]);

  // Process auxiliary view image (reuse mainAssets if same node!)
  useEffect(() => {
    if (!auxNode?.imageUrl) return;
    if (auxNode.imageUrl === mainNode?.imageUrl && mainAssets) {
      setAuxAssets(mainAssets);
      return;
    }
    let cancelled = false;
    processArtifactImage(auxNode.imageUrl).then((res) => {
      if (!cancelled && res) setAuxAssets(res);
    });
    return () => {
      cancelled = true;
    };
  }, [auxNode?.imageUrl, mainNode?.imageUrl, mainAssets]);

  const pickStyledUrl = (assets: ProcessedImageAssets | null, style: ViewRenderStyle, fallback: string) => {
    if (!assets) return fallback;
    if (style === 'clean_white' && assets.isLightBg) return assets.cleanWhite;
    return assets.original;
  };

  const derived = useMemo(() => {
    const L = clampNum(length, 0.5, 9999);
    const W = clampNum(width, 0.5, 9999);
    const H = clampNum(height, 0.5, 9999);
    const k = unit === 'cm' ? 10 : 1;
    const Lmm = Math.round(L * k * 10) / 10;
    const Wmm = Math.round(W * k * 10) / 10;
    const Hmm = Math.round(H * k * 10) / 10;
    const alt =
      unit === 'mm'
        ? `${(Lmm / 10).toFixed(1)} × ${(Wmm / 10).toFixed(1)} × ${(Hmm / 10).toFixed(1)} cm`
        : `${Lmm} × ${Wmm} × ${Hmm} mm`;
    const boxInner = `${Math.ceil(Lmm + 24)} × ${Math.ceil(Wmm + 24)} × ${Math.ceil(Hmm + 20)} mm`;
    const summaryText = `${prefixL} ${fmtDim(L, unit)} × ${prefixW} ${fmtDim(W, unit)} × ${prefixH} ${fmtDim(H, unit)}（公差 ${tolerance}）`;
    return { L, W, H, Lmm, Wmm, Hmm, alt, boxInner, summaryText };
  }, [length, width, height, unit, prefixL, prefixW, prefixH, tolerance]);

  const palette = useMemo(() => {
    if (dnaColors.length > 0) return dnaColors.slice(0, 5);
    return [
      { name: '主器青铜/釉', hex: '#6E7A5E' },
      { name: '古法描金', hex: '#C2A05B' },
      { name: '暗部包浆', hex: '#3B3A32' },
      { name: '宣纸衬底', hex: '#F3EFE6' },
    ];
  }, [dnaColors]);

  // Main view frame coordinates by layout
  const mainFrame = useMemo(() => {
    if (layout === 'single_detail') {
      return { x: PAD + 190, y: BODY_TOP + 62, w: SVG_W - PAD * 2 - 420, h: BODY_H - 148 };
    }
    if (layout === 'flat_craft') {
      return { x: PAD + 135, y: BODY_TOP + 70, w: 540, h: BODY_H - 165 };
    }
    // engineering_sheet (left 58% is main front view)
    return { x: PAD + 145, y: BODY_TOP + 62, w: 510, h: BODY_H - 150 };
  }, [layout]);

  const mainImgRect = useMemo(
    () =>
      computeMeetRect(
        mainFrame,
        mainAssets?.naturalWidth || 1,
        mainAssets?.naturalHeight || 1
      ),
    [mainFrame, mainAssets]
  );

  // Interactive drag for tight bounding box corners & custom local pins
  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = dragRef.current;
    const svg = svgRef.current;
    if (!d || !svg) return;
    const rect = svg.getBoundingClientRect();
    const dxSvg = ((e.clientX - d.startClientX) / rect.width) * SVG_W;
    const dySvg = ((e.clientY - d.startClientY) / rect.height) * SVG_H;

    if (d.kind === 'pin_target' || d.kind === 'pin_text') {
      if (!d.origPin || !d.pinId) return;
      const dxPct = (dxSvg / SVG_W) * 100;
      const dyPct = (dySvg / SVG_H) * 100;
      setExtraPins((prev) =>
        prev.map((pin) => {
          if (pin.id !== d.pinId) return pin;
          return d.kind === 'pin_target'
            ? { ...pin, ax: clampNum(d.origPin!.ax + dxPct, 3, 97), ay: clampNum(d.origPin!.ay + dyPct, 7, 82) }
            : { ...pin, tx: clampNum(d.origPin!.tx + dxPct, 5, 95), ty: clampNum(d.origPin!.ty + dyPct, 7, 82) };
        })
      );
      return;
    }

    const dxN = dxSvg / Math.max(1, mainImgRect.w);
    const dyN = dySvg / Math.max(1, mainImgRect.h);
    const ob = d.origBox;
    if (d.kind === 'move') {
      setMainBox({
        ...ob,
        x: clampNum(ob.x + dxN, 0.005, 0.995 - ob.w),
        y: clampNum(ob.y + dyN, 0.005, 0.995 - ob.h),
      });
    } else if (d.kind === 'nw') {
      const nx = clampNum(ob.x + dxN, 0.005, ob.x + ob.w - 0.08);
      const ny = clampNum(ob.y + dyN, 0.005, ob.y + ob.h - 0.08);
      setMainBox({ x: nx, y: ny, w: ob.x + ob.w - nx, h: ob.y + ob.h - ny });
    } else if (d.kind === 'ne') {
      const nw = clampNum(ob.w + dxN, 0.08, 0.995 - ob.x);
      const ny = clampNum(ob.y + dyN, 0.005, ob.y + ob.h - 0.08);
      setMainBox({ x: ob.x, y: ny, w: nw, h: ob.y + ob.h - ny });
    } else if (d.kind === 'sw') {
      const nx = clampNum(ob.x + dxN, 0.005, ob.x + ob.w - 0.08);
      const nh = clampNum(ob.h + dyN, 0.08, 0.995 - ob.y);
      setMainBox({ x: nx, y: ob.y, w: ob.x + ob.w - nx, h: nh });
    } else if (d.kind === 'se') {
      const nw = clampNum(ob.w + dxN, 0.08, 0.995 - ob.x);
      const nh = clampNum(ob.h + dyN, 0.08, 0.995 - ob.y);
      setMainBox({ x: ob.x, y: ob.y, w: nw, h: nh });
    }
  };

  const handleSvgPointerUp = () => {
    dragRef.current = null;
  };

  const handleAddPin = () => {
    const label = newPinText.trim();
    if (!label) return;
    const idx = extraPins.length;
    setExtraPins((prev) => [
      ...prev,
      {
        id: `pin-${Date.now()}`,
        label,
        ax: 30,
        ay: 24 + (idx % 4) * 14,
        tx: 10,
        ty: 22 + (idx % 4) * 14,
      },
    ]);
    setNewPinText('');
  };

  const serializeCleanSvg = (): string => {
    const svg = svgRef.current;
    if (!svg) return '';
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.querySelectorAll('[data-interactive-only="true"]').forEach((el) => el.remove());
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
    clone.setAttribute('width', String(SVG_W));
    clone.setAttribute('height', String(SVG_H));
    return new XMLSerializer().serializeToString(clone);
  };

  const renderHighResPng = async (): Promise<string> => {
    const svgStr = serializeCleanSvg();
    const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const im = new Image();
        im.onload = () => resolve(im);
        im.onerror = () => reject(new Error('SVG 渲染失败'));
        im.src = url;
      });
      const canvas = document.createElement('canvas');
      canvas.width = SVG_W * 2;
      canvas.height = SVG_H * 2;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('画布初始化失败');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.scale(2, 2);
      ctx.drawImage(img, 0, 0, SVG_W, SVG_H);
      return canvas.toDataURL('image/png');
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  const buildSpec = (): DimensionSpecPayload => ({
    length: derived.L,
    width: derived.W,
    height: derived.H,
    unit,
    tolerance,
    materialNote,
    craftNote,
    colorNote,
    shrinkageNote,
    layout,
    summaryText: derived.summaryText,
  });

  const handleApplyCanvas = async () => {
    setExporting(true);
    try {
      const png = await renderHighResPng();
      const title = `${(taskTitle || mainNode.title).split('·')[0].trim().slice(0, 12)} · 工程打样图 ${derived.L}×${derived.W}×${derived.H}${unit}`;
      await onApplyToCanvas(png, title, buildSpec());
      setSavedNotice('已贴回画布！');
      setTimeout(() => onClose(), 420);
    } finally {
      setExporting(false);
    }
  };

  const handleDownloadPng = async () => {
    setExporting(true);
    try {
      const png = await renderHighResPng();
      const a = document.createElement('a');
      a.href = png;
      a.download = `${(taskTitle || '文创').slice(0, 14)}_打样工程图_${derived.L}x${derived.W}x${derived.H}${unit}.png`;
      a.click();
    } finally {
      setExporting(false);
    }
  };

  const handleDownloadSvg = () => {
    const svgStr = serializeCleanSvg();
    const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(taskTitle || '文创').slice(0, 14)}_打样工程图_${derived.L}x${derived.W}x${derived.H}${unit}.svg`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // Main artifact bounding box in SVG coordinates
  const bx = mainImgRect.x + mainBox.x * mainImgRect.w;
  const by = mainImgRect.y + mainBox.y * mainImgRect.h;
  const bw = mainBox.w * mainImgRect.w;
  const bh = mainBox.h * mainImgRect.h;

  // Put L and H callouts cleanly outside the artifact image onto pure white engineering margin
  const bottomOffset = Math.max(40, mainImgRect.y + mainImgRect.h - (by + bh) + 38);
  const rightOffset = Math.max(48, mainImgRect.x + mainImgRect.w - (bx + bw) + 52);
  const topOffset = Math.max(30, by - mainImgRect.y + 26);

  const todayStr = new Date().toISOString().slice(0, 10);
  const drawingCode = `BY-${todayStr.replace(/-/g, '').slice(2, 6)}-01`;

  const mainDisplayUrl = pickStyledUrl(mainAssets, mainStyle, mainNode.imageUrl || '');
  const auxDisplayUrl = pickStyledUrl(auxAssets, auxStyle, auxNode.imageUrl || '');
  // Section C (彩色材质效果参照) should ALWAYS show a colored artifact/product photo, never black-and-white lineart!
  const colorRefNode =
    mainNode.role !== 'lineart'
      ? mainNode
      : auxNode.role !== 'lineart'
        ? auxNode
        : sourceNode.role !== 'lineart'
          ? sourceNode
          : selectableNodes.find((n) => n.role !== 'lineart') || mainNode;
  const refColorUrl =
    colorRefNode.id === mainNode.id
      ? mainAssets?.original || colorRefNode.imageUrl || ''
      : colorRefNode.id === auxNode.id
        ? auxAssets?.original || colorRefNode.imageUrl || ''
        : colorRefNode.imageUrl || '';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[3px] flex items-center justify-center p-2.5 md:p-4"
      onClick={onClose}
    >
      <div
        className="bg-[#F6F5F1] rounded-2xl border border-black/15 w-full max-w-[1380px] max-h-[95vh] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="px-5 py-3 bg-white border-b border-black/[0.07] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-[#E9F3F1] text-[#135B56] flex items-center justify-center">
              <Ruler className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-[#1A1D1C]">
                文创产品工厂打样图工作台（基于真实文物/方案图 · A3 工程标准）
              </h3>
              <p className="text-[11px] text-[#7A7F7C]">
                自动识别器物真实轮廓并标注精准长宽高虚线标尺，组合主视图、工程线稿/多视角、色卡材质参照与工厂技术要求
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-black/5 text-[#6E7370] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Main Split Body */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* Left Controls */}
          <div className="w-full lg:w-[345px] shrink-0 bg-white border-b lg:border-b-0 lg:border-r border-black/[0.07] p-4 overflow-y-auto space-y-3.5">
            {/* 1. Sheet Layout Selector */}
            <div>
              <div className="text-[11px] font-semibold text-[#545956] mb-1.5">1. 打样图纸版式（A3 横版）</div>
              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#F3F1EB]">
                {(
                  [
                    { id: 'engineering_sheet', label: '标准工程单', icon: <LayoutGrid className="w-3.5 h-3.5" /> },
                    { id: 'single_detail', label: '单图全幅', icon: <ImageIcon className="w-3.5 h-3.5" /> },
                    { id: 'flat_craft', label: '徽章/贴片', icon: <Layers className="w-3.5 h-3.5" /> },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setLayout(item.id)}
                    className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-all ${
                      layout === item.id
                        ? 'bg-white text-[#135B56] shadow-xs'
                        : 'text-[#6E7370] hover:text-[#1A1D1C]'
                    }`}
                  >
                    {item.icon}
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 2. View Image & Real AI Lineart Picker */}
            <div className="rounded-xl bg-[#FAF8F4] border border-black/[0.06] p-3 space-y-2.5">
              <div className="text-[11px] font-bold text-[#1A1D1C]">2. 图纸主图与辅助视图</div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[10.5px] font-medium text-[#6E7370]">A 区主视图（画布图稿）</span>
                  <div className="inline-flex rounded-md bg-white border border-black/10 p-0.5 text-[10px]">
                    <button
                      type="button"
                      onClick={() => {
                        setMainNodeId(sourceNode.id);
                        setMainStyle('original');
                      }}
                      className={`px-1.5 py-0.5 rounded cursor-pointer ${
                        mainNode.id !== canvasLineartNode?.id ? 'bg-[#135B56] text-white font-semibold' : 'text-[#6E7370]'
                      }`}
                    >
                      原图
                    </button>
                    {canvasLineartNode ? (
                      <button
                        type="button"
                        onClick={() => {
                          setMainNodeId(canvasLineartNode.id);
                          setMainStyle('clean_white');
                          if (auxNodeId === canvasLineartNode.id) {
                            setAuxNodeId(canvasMultiviewNode?.id || sourceNode.id);
                          }
                        }}
                        className={`px-1.5 py-0.5 rounded cursor-pointer ${
                          mainNode.id === canvasLineartNode.id ? 'bg-[#135B56] text-white font-semibold' : 'text-[#6E7370]'
                        }`}
                      >
                        AI 白描线稿
                      </button>
                    ) : (
                      onGenerateAiByDimensions && (
                        <button
                          type="button"
                          onClick={() => {
                            onGenerateAiByDimensions(buildSpec(), 'lineart');
                            onClose();
                          }}
                          className="px-1.5 py-0.5 rounded text-[#135B56] hover:bg-[#E9F3F1] font-medium cursor-pointer"
                        >
                          + AI提线稿
                        </button>
                      )
                    )}
                  </div>
                </div>
                <select
                  value={mainNode.id}
                  onChange={(e) => {
                    setMainNodeId(e.target.value);
                    setMainStyle('original');
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-black/15 text-xs focus:outline-none focus:border-[#135B56]"
                >
                  {selectableNodes.map((n) => (
                    <option key={n.id} value={n.id}>
                      [{n.badge}] {n.title.slice(0, 18)}
                    </option>
                  ))}
                </select>
                <div className="text-[10px] text-[#868B87] mt-1">
                  线稿仅使用 AI 提取的高精度白描线稿（绝不用失真滤镜糊图）
                </div>
              </div>

              {layout === 'engineering_sheet' && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[10.5px] font-medium text-[#6E7370]">B 区右上辅图（线稿 / 三视图）</span>
                    {auxAssets?.isLightBg && (
                      <button
                        type="button"
                        onClick={() => setAuxStyle((s) => (s === 'clean_white' ? 'original' : 'clean_white'))}
                        className="text-[10px] text-[#135B56] hover:underline cursor-pointer"
                      >
                        {auxStyle === 'clean_white' ? '已去灰底' : '一键去灰底'}
                      </button>
                    )}
                  </div>
                  <select
                    value={auxNode.id}
                    onChange={(e) => {
                      setAuxNodeId(e.target.value);
                      setAuxStyle('original');
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-black/15 text-xs focus:outline-none focus:border-[#135B56]"
                  >
                    {selectableNodes.map((n) => (
                      <option key={n.id} value={n.id}>
                        [{n.badge}] {n.title.slice(0, 18)}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* 3. L / W / H Dimensions */}
            <div className="rounded-xl bg-[#FAF8F4] border border-black/[0.06] p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-[#1A1D1C]">3. 输入产品精确长宽高</span>
                <div className="inline-flex rounded-lg bg-white border border-black/10 p-0.5 text-[10.5px]">
                  {(['mm', 'cm'] as const).map((u) => (
                    <button
                      key={u}
                      type="button"
                      onClick={() => setUnit(u)}
                      className={`px-2 py-0.5 rounded-md font-mono font-semibold cursor-pointer ${
                        unit === u ? 'bg-[#135B56] text-white' : 'text-[#6E7370]'
                      }`}
                    >
                      {u}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <input
                    type="text"
                    value={prefixL}
                    onChange={(e) => setPrefixL(e.target.value)}
                    className="w-full text-[10px] text-[#6E7370] bg-transparent mb-0.5 outline-none focus:text-[#135B56]"
                  />
                  <input
                    type="number"
                    min={0.5}
                    max={9999}
                    step="any"
                    value={length}
                    onChange={(e) => setLength(Number(e.target.value) || 0)}
                    className="w-full px-2 py-1.5 rounded-lg bg-white border border-black/15 text-xs font-mono font-bold text-[#1A1D1C] focus:outline-none focus:border-[#135B56]"
                  />
                </div>
                <div>
                  <input
                    type="text"
                    value={prefixW}
                    onChange={(e) => setPrefixW(e.target.value)}
                    className="w-full text-[10px] text-[#6E7370] bg-transparent mb-0.5 outline-none focus:text-[#135B56]"
                  />
                  <input
                    type="number"
                    min={0.5}
                    max={9999}
                    step="any"
                    value={width}
                    onChange={(e) => setWidth(Number(e.target.value) || 0)}
                    className="w-full px-2 py-1.5 rounded-lg bg-white border border-black/15 text-xs font-mono font-bold text-[#1A1D1C] focus:outline-none focus:border-[#135B56]"
                  />
                </div>
                <div>
                  <input
                    type="text"
                    value={prefixH}
                    onChange={(e) => setPrefixH(e.target.value)}
                    className="w-full text-[10px] text-[#6E7370] bg-transparent mb-0.5 outline-none focus:text-[#135B56]"
                  />
                  <input
                    type="number"
                    min={0.5}
                    max={9999}
                    step="any"
                    value={height}
                    onChange={(e) => setHeight(Number(e.target.value) || 0)}
                    className="w-full px-2 py-1.5 rounded-lg bg-white border border-black/15 text-xs font-mono font-bold text-[#1A1D1C] focus:outline-none focus:border-[#135B56]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-1">
                {PRODUCT_PRESETS.map((pr) => (
                  <button
                    key={pr.label}
                    type="button"
                    onClick={() => {
                      setLayout(pr.layout);
                      setLength(pr.L);
                      setWidth(pr.W);
                      setHeight(pr.H);
                      setUnit(pr.unit);
                      setTolerance(pr.tolerance);
                      setShrinkageNote(pr.shrinkage);
                      setPrefixL(pr.prefixL);
                      setPrefixW(pr.prefixW);
                      setPrefixH(pr.prefixH);
                      if (pr.pins.length > 0) {
                        setExtraPins(
                          pr.pins.map((lbl, idx) => ({
                            id: `pin-pr-${idx}-${Date.now()}`,
                            label: lbl,
                            ax: 28,
                            ay: 26 + idx * 18,
                            tx: 10,
                            ty: 24 + idx * 18,
                          }))
                        );
                      }
                    }}
                    className="px-2 py-0.5 rounded-md bg-white border border-black/10 hover:border-[#135B56] hover:text-[#135B56] text-[10px] text-[#545956] cursor-pointer"
                  >
                    {pr.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 4. Local Detail Callout Pins */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-[#545956]">4. 局部细部引线标注（可拖动）</div>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={newPinText}
                  onChange={(e) => setNewPinText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddPin();
                    }
                  }}
                  placeholder="如：口径 Ø72mm / 壁厚 3.5mm"
                  className="flex-1 px-2.5 py-1.5 rounded-lg border border-black/15 text-xs focus:outline-none focus:border-[#135B56]"
                />
                <button
                  type="button"
                  onClick={handleAddPin}
                  className="px-2.5 py-1.5 rounded-lg bg-[#135B56] hover:bg-[#0F4945] text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  加注
                </button>
              </div>
              {extraPins.length > 0 && (
                <div className="space-y-1 max-h-[110px] overflow-y-auto">
                  {extraPins.map((pin) => (
                    <div
                      key={pin.id}
                      className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[#FAF8F4] border border-black/[0.06] text-[11px]"
                    >
                      <input
                        type="text"
                        value={pin.label}
                        onChange={(e) =>
                          setExtraPins((prev) =>
                            prev.map((x) => (x.id === pin.id ? { ...x, label: e.target.value } : x))
                          )
                        }
                        className="flex-1 bg-transparent font-medium text-[#1A1D1C] outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setExtraPins((prev) => prev.filter((x) => x.id !== pin.id))}
                        className="text-[#9CA3AF] hover:text-[#B91C1C] cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 5. Technical Requirements */}
            <div className="space-y-2 pt-2 border-t border-black/[0.06]">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[#545956]">5. 工厂技术要求（印入图签栏）</span>
                <select
                  value={tolerance}
                  onChange={(e) => setTolerance(e.target.value)}
                  className="px-2 py-0.5 rounded border border-black/15 text-[10.5px] bg-white"
                >
                  <option value="±0.15 mm">±0.15 mm</option>
                  <option value="±0.2 mm">±0.2 mm</option>
                  <option value="±0.5 mm">±0.5 mm</option>
                  <option value="±1.0 mm">±1.0 mm</option>
                  <option value="±2.0 mm">±2.0 mm</option>
                </select>
              </div>
              <input
                type="text"
                value={materialNote}
                onChange={(e) => setMaterialNote(e.target.value)}
                placeholder="1. 主材质标准"
                className="w-full px-2.5 py-1.5 rounded-lg border border-black/12 text-[11px] focus:outline-none focus:border-[#135B56]"
              />
              <input
                type="text"
                value={craftNote}
                onChange={(e) => setCraftNote(e.target.value)}
                placeholder="2. 表面工艺要求"
                className="w-full px-2.5 py-1.5 rounded-lg border border-black/12 text-[11px] focus:outline-none focus:border-[#135B56]"
              />
              <input
                type="text"
                value={colorNote}
                onChange={(e) => setColorNote(e.target.value)}
                placeholder="3. Pantone / 核色标准"
                className="w-full px-2.5 py-1.5 rounded-lg border border-black/12 text-[11px] focus:outline-none focus:border-[#135B56]"
              />
              <input
                type="text"
                value={shrinkageNote}
                onChange={(e) => setShrinkageNote(e.target.value)}
                placeholder="4. 公差/收缩率与验收备注"
                className="w-full px-2.5 py-1.5 rounded-lg border border-black/12 text-[11px] focus:outline-none focus:border-[#135B56]"
              />
            </div>
          </div>

          {/* Right Interactive A3 Engineering Drawing Sheet Preview */}
          <div className="flex-1 min-w-0 bg-[#E5E3DC] p-3.5 flex flex-col items-center justify-center overflow-auto">
            <div className="mb-2 w-full max-w-[960px] flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/95 border border-black/10 text-[11px] text-[#545956] shadow-2xs">
                {processingImg ? (
                  <>
                    <Loader2 className="w-3 h-3 animate-spin text-[#135B56]" />
                    正在自动识别器物轮廓并生成白底/线稿...
                  </>
                ) : (
                  <>
                    <Move className="w-3 h-3 text-[#135B56]" />
                    已自动紧贴器物真实边缘 · 可拖动 4 个绿色角点或左侧橙色引线微调标注位置
                  </>
                )}
              </div>
              <div className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded-lg bg-white/95 border border-black/10 shadow-2xs">
                <button
                  type="button"
                  disabled={previewZoom <= 0.6}
                  onClick={() => setPreviewZoom((z) => Math.max(0.6, Number((z - 0.2).toFixed(2))))}
                  className="w-6 h-6 rounded hover:bg-[#F4F3EF] flex items-center justify-center text-[#545956] disabled:opacity-35 cursor-pointer"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewZoom(1)}
                  className="px-1.5 h-6 rounded hover:bg-[#F4F3EF] text-[11px] font-mono font-semibold text-[#1A1D1C] min-w-[44px] cursor-pointer"
                >
                  {Math.round(previewZoom * 100)}%
                </button>
                <button
                  type="button"
                  disabled={previewZoom >= 2.2}
                  onClick={() => setPreviewZoom((z) => Math.min(2.2, Number((z + 0.2).toFixed(2))))}
                  className="w-6 h-6 rounded hover:bg-[#F4F3EF] flex items-center justify-center text-[#545956] disabled:opacity-35 cursor-pointer"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                {previewZoom !== 1 && (
                  <button
                    type="button"
                    onClick={() => setPreviewZoom(1)}
                    className="w-6 h-6 rounded hover:bg-[#F4F3EF] flex items-center justify-center text-[#135B56] cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>

            <div
              style={{ width: `${Math.round(960 * previewZoom)}px`, maxWidth: previewZoom <= 1 ? '100%' : 'none' }}
              className="bg-white rounded-lg shadow-[0_16px_42px_rgba(26,29,28,0.18)] border border-black/15 overflow-hidden transition-[width] duration-150"
            >
              <svg
                ref={svgRef}
                viewBox={`0 0 ${SVG_W} ${SVG_H}`}
                className="w-full h-auto block select-none"
                onPointerMove={handleSvgPointerMove}
                onPointerUp={handleSvgPointerUp}
                onPointerLeave={handleSvgPointerUp}
              >
                {/* Pure White Engineering Sheet */}
                <rect x={0} y={0} width={SVG_W} height={SVG_H} fill="#FFFFFF" />
                <defs>
                  <pattern id="eng-grid" width="28" height="28" patternUnits="userSpaceOnUse">
                    <path d="M 28 0 L 0 0 0 28" fill="none" stroke="#F1F3F5" strokeWidth="0.7" />
                  </pattern>
                </defs>
                <rect x={PAD} y={BODY_TOP} width={SVG_W - PAD * 2} height={BODY_H} fill="url(#eng-grid)" />

                {/* Outer Standard A3 Drawing Border */}
                <rect x={PAD} y={PAD} width={SVG_W - PAD * 2} height={SVG_H - PAD * 2} fill="none" stroke="#1E293B" strokeWidth={2.2} />

                {/* ==================== TOP TITLE STRIP ==================== */}
                <rect x={PAD} y={PAD} width={SVG_W - PAD * 2} height={TOP_BAR_H} fill="#F8FAFC" stroke="#1E293B" strokeWidth={1.6} />
                <text x={PAD + 16} y={PAD + 28} fontSize={17} fontWeight={700} fill="#0F172A">
                  {`博韵云创 · ${taskTitle.slice(0, 28)} — 工厂打样尺寸标注图`}
                </text>
                <text x={SVG_W - PAD - 16} y={PAD + 27} textAnchor="end" fontSize={13} fontWeight={600} fill="#475569" fontFamily="monospace">
                  {`图号：${drawingCode}  |  版本：V1.0  |  单位：${unit.toUpperCase()}  |  图幅：A3`}
                </text>

                {/* ==================== MAIN ARTIFACT / PRODUCT VIEW ==================== */}
                <text x={PAD + 16} y={BODY_TOP + 26} fontSize={13} fontWeight={700} fill="#135B56">
                  {layout === 'flat_craft'
                    ? 'A. 正面平面图案与异形轮廓（外尺寸标注）'
                    : layout === 'single_detail'
                      ? 'A. 主视图 / 多视角全幅尺寸标定'
                      : 'A. 主视图（正面形态 · 总体尺寸与细部标注）'}
                </text>

                {mainDisplayUrl && (
                  <>
                    <image
                      href={mainDisplayUrl}
                      x={mainFrame.x}
                      y={mainFrame.y}
                      width={mainFrame.w}
                      height={mainFrame.h}
                      preserveAspectRatio="xMidYMid meet"
                    />
                    {mainAssets && !mainAssets.isLightBg && (
                      <rect
                        x={mainImgRect.x}
                        y={mainImgRect.y}
                        width={mainImgRect.w}
                        height={mainImgRect.h}
                        fill="none"
                        stroke="#CBD5E1"
                        strokeWidth={1}
                      />
                    )}
                  </>
                )}

                {/* Tight Product Silhouette Guide Box (subtle dashed, draggable in editor) */}
                <rect
                  x={bx}
                  y={by}
                  width={bw}
                  height={bh}
                  fill="transparent"
                  stroke={layout === 'flat_craft' ? '#DC2626' : '#135B56'}
                  strokeWidth={layout === 'flat_craft' ? 1.4 : 1}
                  strokeDasharray="5 4"
                  strokeOpacity={layout === 'flat_craft' ? 0.7 : 0.4}
                  className="cursor-move"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    (e.currentTarget as Element).setPointerCapture(e.pointerId);
                    dragRef.current = {
                      kind: 'move',
                      startClientX: e.clientX,
                      startClientY: e.clientY,
                      origBox: { ...mainBox },
                    };
                  }}
                />

                {/* 4 Draggable Corner Handles (auto-removed on PNG/SVG export) */}
                {(
                  [
                    { kind: 'nw' as const, x: bx, y: by, cursor: 'nwse-resize' },
                    { kind: 'ne' as const, x: bx + bw, y: by, cursor: 'nesw-resize' },
                    { kind: 'sw' as const, x: bx, y: by + bh, cursor: 'nesw-resize' },
                    { kind: 'se' as const, x: bx + bw, y: by + bh, cursor: 'nwse-resize' },
                  ]
                ).map((h) => (
                  <circle
                    key={h.kind}
                    data-interactive-only="true"
                    cx={h.x}
                    cy={h.y}
                    r={6.5}
                    fill="#135B56"
                    stroke="#FFFFFF"
                    strokeWidth={2.2}
                    style={{ cursor: h.cursor }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      (e.currentTarget as Element).setPointerCapture(e.pointerId);
                      dragRef.current = {
                        kind: h.kind,
                        startClientX: e.clientX,
                        startClientY: e.clientY,
                        origBox: { ...mainBox },
                      };
                    }}
                  />
                ))}

                {/* Bottom Horizontal L Dimension */}
                <SvgDimLine
                  p1={[bx, by + bh]}
                  p2={[bx + bw, by + bh]}
                  extDir={[0, 1]}
                  offset={bottomOffset}
                  label={`${prefixL} ${fmtDim(derived.L, unit)}`}
                />

                {/* Right Vertical H Dimension (or W for flat craft) */}
                <SvgDimLine
                  p1={[bx + bw, by]}
                  p2={[bx + bw, by + bh]}
                  extDir={[1, 0]}
                  offset={rightOffset}
                  label={
                    layout === 'flat_craft'
                      ? `${prefixW} ${fmtDim(derived.W, unit)}`
                      : `${prefixH} ${fmtDim(derived.H, unit)}`
                  }
                />

                {/* Top W Dimension in single_detail mode */}
                {layout === 'single_detail' && (
                  <SvgDimLine
                    p1={[bx, by]}
                    p2={[bx + bw, by]}
                    extDir={[0, -1]}
                    offset={topOffset}
                    label={`${prefixW} ${fmtDim(derived.W, unit)}`}
                    strokeColor="#475569"
                    textColor="#334155"
                    fontSize={14}
                  />
                )}

                {/* ==================== RIGHT SIDE PANELS BY LAYOUT ==================== */}
                {layout === 'engineering_sheet' && (
                  <g>
                    {/* Vertical divider between Main View and Right Column */}
                    <line x1={825} y1={BODY_TOP} x2={825} y2={BODY_TOP + BODY_H} stroke="#1E293B" strokeWidth={1.5} />
                    {/* Horizontal divider between Top-Right (Aux Lineart/Side View) and Bottom-Right (Color Ref + Swatches) */}
                    <line x1={825} y1={BODY_TOP + 390} x2={SVG_W - PAD} y2={BODY_TOP + 390} stroke="#1E293B" strokeWidth={1.4} />

                    {/* Top-Right: B. Auxiliary Lineart / Side / Multiview (truthful title & label!) */}
                    <text x={842} y={BODY_TOP + 26} fontSize={13} fontWeight={700} fill="#135B56">
                      {auxNode.role === 'multiview'
                        ? 'B. 同源多视角三视图（正 / 侧 / 俯）'
                        : auxNode.role === 'lineart'
                          ? 'B. AI 高精度白描工程线稿'
                          : auxNode.role === 'exploded'
                            ? 'B. 结构拆分爆炸图参照'
                            : 'B. 辅助参考视图（可切换三视图/线稿）'}
                    </text>
                    {auxDisplayUrl && auxNode.id !== mainNode.id ? (() => {
                      const af = { x: 878, y: BODY_TOP + 44, w: 380, h: 274 };
                      const ar = computeMeetRect(af, auxAssets?.naturalWidth || 1, auxAssets?.naturalHeight || 1);
                      const ab = auxAssets?.tightBox || { x: 0.14, y: 0.08, w: 0.72, h: 0.84 };
                      const abx = ar.x + ab.x * ar.w;
                      const aby = ar.y + ab.y * ar.h;
                      const abw = ab.w * ar.w;
                      const abh = ab.h * ar.h;
                      const bottomAuxLabel =
                        auxNode.role === 'multiview'
                          ? `${prefixW} ${fmtDim(derived.W, unit)}`
                          : auxNode.role === 'lineart'
                            ? `${prefixL} ${fmtDim(derived.L, unit)}`
                            : `${prefixW} ${fmtDim(derived.W, unit)}`;
                      return (
                        <g>
                          <image
                            href={auxDisplayUrl}
                            x={af.x}
                            y={af.y}
                            width={af.w}
                            height={af.h}
                            preserveAspectRatio="xMidYMid meet"
                          />
                          <SvgDimLine
                            p1={[abx, aby + abh]}
                            p2={[abx + abw, aby + abh]}
                            extDir={[0, 1]}
                            offset={Math.max(26, ar.y + ar.h - (aby + abh) + 26)}
                            label={bottomAuxLabel}
                            fontSize={13.5}
                          />
                          <SvgDimLine
                            p1={[abx + abw, aby]}
                            p2={[abx + abw, aby + abh]}
                            extDir={[1, 0]}
                            offset={Math.max(34, ar.x + ar.w - (abx + abw) + 36)}
                            label={`${prefixH} ${fmtDim(derived.H, unit)}`}
                            fontSize={13.5}
                          />
                        </g>
                      );
                    })() : (
                      <g>
                        <rect
                          x={856}
                          y={BODY_TOP + 54}
                          width={492}
                          height={292}
                          rx={8}
                          fill="#F8FAFC"
                          stroke="#CBD5E1"
                          strokeWidth={1.5}
                          strokeDasharray="8 6"
                        />
                        <text x={1102} y={BODY_TOP + 185} textAnchor="middle" fontSize={14} fontWeight={700} fill="#475569">
                          待补充侧视 / 俯视三视图或工程线稿
                        </text>
                        <text x={1102} y={BODY_TOP + 212} textAnchor="middle" fontSize={12} fill="#64748B">
                          请在左侧选择另一张画布图稿，或点击下方「AI 生成同比例白底三视图」
                        </text>
                      </g>
                    )}

                    {/* Bottom-Right: C. Color / Material Reference + Swatches + Summary */}
                    <text x={842} y={BODY_TOP + 416} fontSize={13} fontWeight={700} fill="#135B56">
                      C. 彩色材质效果参照与色卡
                    </text>
                    <rect x={844} y={BODY_TOP + 432} width={220} height={220} rx={6} fill="#F8FAFC" stroke="#CBD5E1" strokeWidth={1.2} />
                    {refColorUrl && (
                      <image
                        href={refColorUrl}
                        x={850}
                        y={BODY_TOP + 438}
                        width={208}
                        height={208}
                        preserveAspectRatio="xMidYMid meet"
                      />
                    )}

                    {/* Swatches + Spec Summary */}
                    <text x={1084} y={BODY_TOP + 448} fontSize={12.5} fontWeight={700} fill="#0F172A">
                      核心配色核样色卡
                    </text>
                    {palette.map((c, idx) => (
                      <g key={c.hex + idx}>
                        <rect
                          x={1084}
                          y={BODY_TOP + 458 + idx * 30}
                          width={24}
                          height={20}
                          rx={3}
                          fill={c.hex}
                          stroke="#94A3B8"
                          strokeWidth={0.8}
                        />
                        <text x={1116} y={BODY_TOP + 473 + idx * 30} fontSize={12} fill="#1E293B" fontWeight={600}>
                          {c.name}
                        </text>
                        <text x={SVG_W - PAD - 16} y={BODY_TOP + 473 + idx * 30} textAnchor="end" fontSize={11.5} fill="#64748B" fontFamily="monospace">
                          {c.hex.toUpperCase()}
                        </text>
                      </g>
                    ))}

                    <line x1={1084} y1={BODY_TOP + 616} x2={SVG_W - PAD - 16} y2={BODY_TOP + 616} stroke="#E2E8F0" />
                    <text x={1084} y={BODY_TOP + 636} fontSize={12} fill="#475569">
                      {`建议礼盒内径：${derived.boxInner}`}
                    </text>
                    <text x={1084} y={BODY_TOP + 654} fontSize={11} fill="#64748B">
                      （已预留 12mm EVA 防震内托余量）
                    </text>
                  </g>
                )}

                {layout === 'flat_craft' && (
                  <g>
                    <line x1={825} y1={BODY_TOP} x2={825} y2={BODY_TOP + BODY_H} stroke="#1E293B" strokeWidth={1.5} />
                    <text x={844} y={BODY_TOP + 28} fontSize={13.5} fontWeight={700} fill="#135B56">
                      B. 剖面厚度层级结构示意（总厚 {fmtDim(derived.H, unit)}）
                    </text>

                    {/* 4-Layer Real Craft Cross-Section Diagram */}
                    {(() => {
                      const layers = [
                        { name: '1. 表面防护层', desc: '透明环氧滴胶 / 保护哑油', h: 36, ratio: 0.18, fill: '#E0F2FE', stroke: '#0284C7' },
                        { name: '2. 色彩/图案层', desc: 'UV 平板彩印 / 烤漆珐琅填色', h: 24, ratio: 0.1, fill: '#FEF3C7', stroke: '#D97706' },
                        { name: '3. 金属/亚克力基层', desc: '锌合金压铸 / 高透亚克力主体', h: 92, ratio: 0.48, fill: '#E2E8F0', stroke: '#334155' },
                        { name: '4. 背面配件层', desc: '强磁软磁胶片 / 别针底座', h: 48, ratio: 0.24, fill: '#334155', stroke: '#0F172A' },
                      ];
                      let curY = BODY_TOP + 105;
                      const startY = curY;
                      const barX = 910;
                      const barW = 240;
                      const totalH = layers.reduce((acc, l) => acc + l.h, 0);
                      return (
                        <g>
                          {layers.map((ly) => {
                            const y = curY;
                            curY += ly.h;
                            const estMm = Math.max(0.2, Math.round(derived.Hmm * ly.ratio * 10) / 10);
                            return (
                              <g key={ly.name}>
                                <rect x={barX} y={y} width={barW} height={ly.h} fill={ly.fill} stroke={ly.stroke} strokeWidth={1.6} />
                                <line x1={barX + barW} y1={y + ly.h / 2} x2={barX + barW + 26} y2={y + ly.h / 2} stroke="#475569" strokeDasharray="4 3" />
                                <text x={barX + barW + 34} y={y + ly.h / 2 - 2} fontSize={12.5} fontWeight={700} fill="#0F172A">
                                  {`${ly.name} ≈ ${estMm}mm`}
                                </text>
                                <text x={barX + barW + 34} y={y + ly.h / 2 + 14} fontSize={11} fill="#64748B">
                                  {ly.desc}
                                </text>
                              </g>
                            );
                          })}
                          <SvgDimLine
                            p1={[barX, startY]}
                            p2={[barX, startY + totalH]}
                            extDir={[-1, 0]}
                            offset={42}
                            label={`总厚 ${fmtDim(derived.H, unit)}`}
                            fontSize={13}
                          />
                        </g>
                      );
                    })()}

                    {/* Color Reference below cross section */}
                    <line x1={825} y1={BODY_TOP + 390} x2={SVG_W - PAD} y2={BODY_TOP + 390} stroke="#1E293B" strokeWidth={1.2} />
                    <text x={844} y={BODY_TOP + 420} fontSize={13} fontWeight={700} fill="#135B56">
                      C. 刀模线与图层规范
                    </text>
                    <text x={844} y={BODY_TOP + 450} fontSize={12.5} fill="#334155">
                      • 红色虚线框：异形外轮廓裁切 / 刀模参考范围（请制版师傅按 1.5mm 出血复核）
                    </text>
                    <text x={844} y={BODY_TOP + 478} fontSize={12.5} fill="#334155">
                      • 成品总体尺寸：{`${derived.L} × ${derived.W} × ${derived.H} ${unit}`}（{derived.alt}）
                    </text>
                    <text x={844} y={BODY_TOP + 506} fontSize={12.5} fill="#334155">
                      • 背面强磁需通过 500g 拉力与 48 小时防脱落核验
                    </text>
                    {palette.map((c, idx) => (
                      <g key={c.hex + idx}>
                        <rect x={844 + idx * 104} y={BODY_TOP + 545} width={88} height={36} rx={5} fill={c.hex} stroke="#94A3B8" />
                        <text x={888 + idx * 104} y={BODY_TOP + 600} textAnchor="middle" fontSize={11} fontWeight={600} fill="#334155">
                          {c.name}
                        </text>
                        <text x={888 + idx * 104} y={BODY_TOP + 616} textAnchor="middle" fontSize={10.5} fill="#64748B" fontFamily="monospace">
                          {c.hex.toUpperCase()}
                        </text>
                      </g>
                    ))}
                  </g>
                )}

                {/* ==================== CUSTOM DRAGGABLE LOCAL DETAIL PINS ==================== */}
                {extraPins.map((pin) => {
                  const ax = (pin.ax / 100) * SVG_W;
                  const ay = (pin.ay / 100) * SVG_H;
                  const tx = (pin.tx / 100) * SVG_W;
                  const ty = (pin.ty / 100) * SVG_H;
                  const pw = Math.max(84, pin.label.length * 12.5 + 20);
                  return (
                    <g key={pin.id}>
                      <polyline
                        points={`${ax},${ay} ${(ax + tx) / 2},${ty} ${tx},${ty}`}
                        fill="none"
                        stroke="#FFFFFF"
                        strokeWidth={3.6}
                        strokeOpacity={0.85}
                      />
                      <polyline
                        points={`${ax},${ay} ${(ax + tx) / 2},${ty} ${tx},${ty}`}
                        fill="none"
                        stroke="#C2410C"
                        strokeWidth={1.6}
                        strokeDasharray="6 4"
                      />
                      <circle
                        cx={ax}
                        cy={ay}
                        r={5}
                        fill="#C2410C"
                        stroke="#FFFFFF"
                        strokeWidth={2}
                        className="cursor-grab"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          (e.currentTarget as Element).setPointerCapture(e.pointerId);
                          dragRef.current = {
                            kind: 'pin_target',
                            pinId: pin.id,
                            startClientX: e.clientX,
                            startClientY: e.clientY,
                            origBox: mainBox,
                            origPin: { ...pin },
                          };
                        }}
                      />
                      <g
                        className="cursor-grab"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          (e.currentTarget as Element).setPointerCapture(e.pointerId);
                          dragRef.current = {
                            kind: 'pin_text',
                            pinId: pin.id,
                            startClientX: e.clientX,
                            startClientY: e.clientY,
                            origBox: mainBox,
                            origPin: { ...pin },
                          };
                        }}
                      >
                        <rect
                          x={tx - pw / 2}
                          y={ty - 14}
                          width={pw}
                          height={28}
                          rx={5}
                          fill="#FFFFFF"
                          stroke="#C2410C"
                          strokeWidth={1.4}
                        />
                        <text x={tx} y={ty + 4.5} textAnchor="middle" fontSize={13} fontWeight={700} fill="#7C2D12">
                          {pin.label}
                        </text>
                      </g>
                    </g>
                  );
                })}

                {/* ==================== BOTTOM TECHNICAL REQUIREMENTS & GB TITLE BLOCK ==================== */}
                <g>
                  <rect x={PAD} y={SVG_H - PAD - BOT_BAR_H} width={SVG_W - PAD * 2} height={BOT_BAR_H} fill="#F8FAFC" stroke="#1E293B" strokeWidth={1.8} />
                  {/* Left: Technical Requirements */}
                  <text x={PAD + 16} y={SVG_H - PAD - BOT_BAR_H + 24} fontSize={13} fontWeight={700} fill="#0F172A">
                    技术要求与工艺说明：
                  </text>
                  <text x={PAD + 16} y={SVG_H - PAD - BOT_BAR_H + 49} fontSize={12} fill="#334155">
                    {`1. 材质标准：${materialNote.slice(0, 44)}${materialNote.length > 44 ? '…' : ''}`}
                  </text>
                  <text x={PAD + 16} y={SVG_H - PAD - BOT_BAR_H + 73} fontSize={12} fill="#334155">
                    {`2. 表面工艺：${craftNote.slice(0, 44)}${craftNote.length > 44 ? '…' : ''}`}
                  </text>
                  <text x={PAD + 16} y={SVG_H - PAD - BOT_BAR_H + 97} fontSize={12} fill="#334155">
                    {`3. 色彩标准：${colorNote.slice(0, 44)}${colorNote.length > 44 ? '…' : ''}`}
                  </text>
                  <text x={PAD + 16} y={SVG_H - PAD - BOT_BAR_H + 121} fontSize={12} fill="#334155">
                    {`4. 公差验收：未注公差 ${tolerance}；${shrinkageNote.replace(/^未注公差/, '').slice(0, 38)}${shrinkageNote.length > 38 ? '…' : ''}`}
                  </text>

                  {/* Right: GB-style Title Block Table */}
                  <line x1={825} y1={SVG_H - PAD - BOT_BAR_H} x2={825} y2={SVG_H - PAD} stroke="#1E293B" strokeWidth={1.6} />
                  <line x1={825} y1={SVG_H - PAD - BOT_BAR_H + 49} x2={SVG_W - PAD} y2={SVG_H - PAD - BOT_BAR_H + 49} stroke="#1E293B" strokeWidth={1} />
                  <line x1={825} y1={SVG_H - PAD - BOT_BAR_H + 98} x2={SVG_W - PAD} y2={SVG_H - PAD - BOT_BAR_H + 98} stroke="#1E293B" strokeWidth={1} />
                  <line x1={1156} y1={SVG_H - PAD - BOT_BAR_H} x2={1156} y2={SVG_H - PAD} stroke="#1E293B" strokeWidth={1} />

                  <text x={840} y={SVG_H - PAD - BOT_BAR_H + 18} fontSize={11} fill="#64748B">总体尺寸（{prefixL} × {prefixW} × {prefixH}）</text>
                  <text x={840} y={SVG_H - PAD - BOT_BAR_H + 38} fontSize={13.5} fontWeight={700} fill="#135B56">
                    {`${derived.L}×${derived.W}×${derived.H} ${unit}  (${derived.alt.replace(/\s+/g, '')})`}
                  </text>

                  <text x={1170} y={SVG_H - PAD - BOT_BAR_H + 18} fontSize={11} fill="#64748B">比例 / 公差</text>
                  <text x={1170} y={SVG_H - PAD - BOT_BAR_H + 38} fontSize={13} fontWeight={700} fill="#0F172A">
                    {`1:1 示意 · ${tolerance}`}
                  </text>

                  <text x={840} y={SVG_H - PAD - BOT_BAR_H + 67} fontSize={11} fill="#64748B">合作馆方 / 项目</text>
                  <text x={840} y={SVG_H - PAD - BOT_BAR_H + 87} fontSize={12.5} fontWeight={600} fill="#0F172A">
                    {(museum || '博物馆文创开发').slice(0, 22)}
                  </text>

                  <text x={1170} y={SVG_H - PAD - BOT_BAR_H + 67} fontSize={11} fill="#64748B">设计师 / 日期</text>
                  <text x={1170} y={SVG_H - PAD - BOT_BAR_H + 87} fontSize={12.5} fontWeight={600} fill="#0F172A">
                    {`${designerName} · ${todayStr}`}
                  </text>

                  <text x={840} y={SVG_H - PAD - BOT_BAR_H + 127} fontSize={11} fill="#475569">
                    * AI 辅助工程标注图，开模前须以工厂首样实测为准
                  </text>
                  <text x={1170} y={SVG_H - PAD - BOT_BAR_H + 127} fontSize={12} fontWeight={700} fill="#0F172A">
                    {`签核：_________`}
                  </text>
                </g>
              </svg>
            </div>
          </div>
        </div>

        {/* Bottom Action Bar */}
        <div className="px-5 py-3 bg-white border-t border-black/[0.07] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onGenerateProofingSpec(buildSpec());
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#135B56]/30 bg-[#E9F3F1]/70 hover:bg-[#E9F3F1] text-[#135B56] text-xs font-semibold cursor-pointer"
            >
              <ClipboardList className="w-3.5 h-3.5" />
              按此尺寸同步生成 AI 打样工艺单
            </button>

            {onGenerateAiByDimensions && (
              <button
                type="button"
                onClick={() => {
                  onGenerateAiByDimensions(buildSpec(), 'multiview');
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-black/12 bg-[#FAF8F4] hover:border-[#135B56] hover:text-[#135B56] text-[#1A1D1C] text-xs font-medium cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#B58E49]" />
                AI 生成同比例白底三视图
              </button>
            )}
            {onGenerateAiByDimensions && (
              <button
                type="button"
                onClick={() => {
                  onGenerateAiByDimensions(buildSpec(), 'lineart');
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-black/12 bg-[#FAF8F4] hover:border-[#135B56] hover:text-[#135B56] text-[#1A1D1C] text-xs font-medium cursor-pointer"
              >
                <Wand2 className="w-3.5 h-3.5 text-[#135B56]" />
                AI 提取高精度工程线稿
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {savedNotice && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#135B56]">
                <Check className="w-3.5 h-3.5" />
                {savedNotice}
              </span>
            )}
            <button
              type="button"
              onClick={handleDownloadSvg}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-black/15 hover:border-[#135B56] hover:text-[#135B56] text-xs font-medium text-[#1A1D1C] cursor-pointer"
            >
              <FileCode2 className="w-3.5 h-3.5" />
              导出 SVG 矢量图
            </button>
            <button
              type="button"
              disabled={exporting}
              onClick={() => void handleDownloadPng()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-black/15 hover:border-[#135B56] hover:text-[#135B56] text-xs font-medium text-[#1A1D1C] cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              下载高清 PNG
            </button>
            <button
              type="button"
              disabled={exporting}
              onClick={() => void handleApplyCanvas()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#135B56] hover:bg-[#0F4945] text-white text-xs font-semibold cursor-pointer disabled:opacity-50 shadow-sm"
            >
              {exporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              贴回画布（A3 打样图）
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
