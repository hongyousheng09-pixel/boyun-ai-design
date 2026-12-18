import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Ruler,
  Box,
  Image as ImageIcon,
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
} from 'lucide-react';
import type { CanvasNode } from './types';

export type ProofingBlueprintMode = 'product_overlay' | 'box_blueprint';
export type BoxStructureType = 'tuck_box' | 'lid_base' | 'vertical_sleeve' | 'dieline_combo';
export type BlueprintTheme = 'cad_bw' | 'boyun_editorial';

export interface ExtraCalloutPin {
  id: string;
  label: string;
  /** Target point on canvas (0-100%) */
  ax: number;
  ay: number;
  /** Text anchor point on canvas (0-100%) */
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
  mode: ProofingBlueprintMode;
  boxType: BoxStructureType;
  summaryText: string;
}

interface DimensionProofingModalProps {
  sourceNode: CanvasNode;
  taskTitle: string;
  museum: string;
  designerName: string;
  defaultMaterials: string;
  onClose: () => void;
  onApplyToCanvas: (dataUrl: string, title: string, spec: DimensionSpecPayload) => Promise<void> | void;
  onGenerateProofingSpec: (spec: DimensionSpecPayload) => void;
  onGenerateAiByDimensions?: (spec: DimensionSpecPayload, targetKind: 'multiview' | 'packaging') => void;
}

const DIMENSION_PRESETS: {
  label: string;
  mode: ProofingBlueprintMode;
  boxType?: BoxStructureType;
  L: number;
  W: number;
  H: number;
  unit: 'mm' | 'cm';
  tolerance: string;
  note: string;
}[] = [
  {
    label: '香炉/桌面摆件',
    mode: 'product_overlay',
    L: 110,
    W: 110,
    H: 185,
    unit: 'mm',
    tolerance: '±0.5 mm',
    note: '失蜡铸铜/陶瓷主体，底部配防滑垫',
  },
  {
    label: '翻盖插口彩盒',
    mode: 'box_blueprint',
    boxType: 'tuck_box',
    L: 120,
    W: 85,
    H: 180,
    unit: 'mm',
    tolerance: '±1.0 mm',
    note: '350g 白卡/艺术纸，哑膜+局部烫哑金',
  },
  {
    label: '天地盖礼盒',
    mode: 'box_blueprint',
    boxType: 'lid_base',
    L: 240,
    W: 175,
    H: 78,
    unit: 'mm',
    tolerance: '±1.0 mm',
    note: '1200g 灰板裱 157g 特种纸，内配定型 EVA 植绒内托',
  },
  {
    label: '竖式直筒礼盒',
    mode: 'box_blueprint',
    boxType: 'vertical_sleeve',
    L: 135,
    W: 72,
    H: 215,
    unit: 'mm',
    tolerance: '±1.0 mm',
    note: '双层裱糊硬盒，盒口齐平切边，留 3mm 出血',
  },
  {
    label: '金属冰箱贴',
    mode: 'product_overlay',
    L: 65,
    W: 48,
    H: 4,
    unit: 'mm',
    tolerance: '±0.2 mm',
    note: '锌合金压铸烤漆+仿古鎏金，背面强磁贴片',
  },
  {
    label: '饰品方盒',
    mode: 'box_blueprint',
    boxType: 'dieline_combo',
    L: 92,
    W: 92,
    H: 42,
    unit: 'mm',
    tolerance: '±0.5 mm',
    note: '特种珠光纸精装盒，盒面激凸压纹',
  },
];

const BOX_TYPES: { id: BoxStructureType; name: string; desc: string }[] = [
  { id: 'tuck_box', name: '翻盖插口盒', desc: '单插/双插彩盒，带顶盖与防尘翼' },
  { id: 'lid_base', name: '天地盖礼盒', desc: '精装硬盒下盒结构，带盒壁厚度' },
  { id: 'vertical_sleeve', name: '竖式直筒盒', desc: '立式插筒/香器外盒，直观标长宽高' },
  { id: 'dieline_combo', name: '立体 + 展开刀模', desc: '左 3D 尺寸立体，右平面折痕展开图' },
];

const SVG_W = 1200;
const SVG_H = 860;
const HEADER_H = 0;
const FOOTER_H = 112;
const WORK_H = SVG_H - FOOTER_H - HEADER_H;

function clampNum(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

function fmtDim(v: number, unit: 'mm' | 'cm'): string {
  const clean = Number.isInteger(v) ? String(v) : v.toFixed(1).replace(/\.0$/, '');
  return `${clean}${unit}`;
}

/** Project 3D (x along L, y along W, z along H) onto 2D isometric coordinates */
function createIsoProjector(
  rawL: number,
  rawW: number,
  rawH: number,
  originX: number,
  originY: number,
  maxBoxW: number,
  maxBoxH: number,
  topExtraFactor = 1.0
) {
  const maxD = Math.max(rawL, rawW, rawH, 1);
  // Keep ultra-thin dimensions readable visually while keeping true numbers on labels
  const visL = Math.max(rawL, maxD * 0.14);
  const visW = Math.max(rawW, maxD * 0.14);
  const visH = Math.max(rawH, maxD * 0.12);

  const cosA = Math.cos((27 * Math.PI) / 180);
  const sinA = Math.sin((27 * Math.PI) / 180);

  // Unit-scale bounding box in isometric projection:
  // x_screen = (x * cosA - y * cosA)
  // y_screen = (-x * sinA - y * sinA - z)
  const spanX = (visL + visW) * cosA;
  const spanY = (visL + visW) * sinA + visH * topExtraFactor;
  const scale = Math.min(maxBoxW / Math.max(spanX, 1), maxBoxH / Math.max(spanY, 1));

  // Center the projected solid nicely around (originX, originY)
  const rawMinX = -visW * cosA * scale;
  const rawMaxX = visL * cosA * scale;
  const rawMinY = -((visL + visW) * sinA + visH * topExtraFactor) * scale;
  const rawMaxY = 0;

  const cx = originX - (rawMinX + rawMaxX) / 2;
  const cy = originY - (rawMinY + rawMaxY) / 2;

  const p = (x: number, y: number, z: number): [number, number] => [
    cx + (x * cosA - y * cosA) * scale,
    cy + (-x * sinA - y * sinA - z) * scale,
  ];

  return { p, visL, visW, visH, scale, cosA, sinA };
}

/** Build SVG markup for a clean engineering dashed dimension line between two points offset by (dx, dy) */
interface DimLineDef {
  p1: [number, number];
  p2: [number, number];
  extDir: [number, number];
  offset: number;
  label: string;
  showArrows: boolean;
  strokeColor: string;
  textColor: string;
  bgFill: string;
}

const SvgDimLine: React.FC<DimLineDef> = ({
  p1,
  p2,
  extDir,
  offset,
  label,
  showArrows,
  strokeColor,
  textColor,
  bgFill,
}) => {
  const len = Math.hypot(extDir[0], extDir[1]) || 1;
  const ux = extDir[0] / len;
  const uy = extDir[1] / len;

  const gap = 8;
  const overshoot = 10;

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
  // Arrowhead size
  const ah = 9;
  const aw = 3.8;
  const nx = -ty;
  const ny = tx;

  const pillW = Math.max(66, label.length * 13 + 16);
  const pillH = 26;

  return (
    <g>
      {/* White subtle halo behind extension lines so they remain crisp over dark photos */}
      <line x1={e1s[0]} y1={e1s[1]} x2={e1e[0]} y2={e1e[1]} stroke={bgFill} strokeWidth={3.2} strokeOpacity={0.7} />
      <line x1={e2s[0]} y1={e2s[1]} x2={e2e[0]} y2={e2e[1]} stroke={bgFill} strokeWidth={3.2} strokeOpacity={0.7} />
      {/* Perpendicular extension lines */}
      <line x1={e1s[0]} y1={e1s[1]} x2={e1e[0]} y2={e1e[1]} stroke={strokeColor} strokeWidth={1.35} />
      <line x1={e2s[0]} y1={e2s[1]} x2={e2e[0]} y2={e2e[1]} stroke={strokeColor} strokeWidth={1.35} />
      {/* Dashed engineering dimension line */}
      <line
        x1={d1[0]}
        y1={d1[1]}
        x2={d2[0]}
        y2={d2[1]}
        stroke={strokeColor}
        strokeWidth={1.55}
        strokeDasharray="9 6"
      />
      {showArrows && (
        <>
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
        </>
      )}
      {/* Clean background mask so text breaks the dashed line exactly like CAD reference */}
      <rect
        x={mx - pillW / 2}
        y={my - pillH / 2}
        width={pillW}
        height={pillH}
        rx={4}
        fill={bgFill}
        stroke="none"
      />
      <text
        x={mx}
        y={my + 6}
        textAnchor="middle"
        fill={textColor}
        stroke="none"
        fontSize={17.5}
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
  taskTitle,
  museum,
  designerName,
  defaultMaterials,
  onClose,
  onApplyToCanvas,
  onGenerateProofingSpec,
  onGenerateAiByDimensions,
}) => {
  const initialMode: ProofingBlueprintMode =
    sourceNode.role === 'packaging' ? 'box_blueprint' : 'product_overlay';

  const [mode, setMode] = useState<ProofingBlueprintMode>(initialMode);
  const [boxType, setBoxType] = useState<BoxStructureType>('tuck_box');
  const [theme, setTheme] = useState<BlueprintTheme>('cad_bw');

  const [length, setLength] = useState<number>(initialMode === 'box_blueprint' ? 120 : 110);
  const [width, setWidth] = useState<number>(initialMode === 'box_blueprint' ? 85 : 110);
  const [height, setHeight] = useState<number>(initialMode === 'box_blueprint' ? 180 : 185);
  const [unit, setUnit] = useState<'mm' | 'cm'>('mm');
  const [tolerance, setTolerance] = useState<string>('±0.5 mm');
  const [materialNote, setMaterialNote] = useState<string>(
    defaultMaterials || '按馆藏主材质标准打样，色号与表面肌理需首样核准'
  );
  const [showArrows, setShowArrows] = useState<boolean>(true);
  const [showDepthOnPhoto, setShowDepthOnPhoto] = useState<boolean>(true);
  const [showRefThumb, setShowRefThumb] = useState<boolean>(true);
  const [labelPrefixL, setLabelPrefixL] = useState<string>('长');
  const [labelPrefixW, setLabelPrefixW] = useState<string>('宽');
  const [labelPrefixH, setLabelPrefixH] = useState<string>('高');

  // Product photo overlay bounding box (normalized 0..1 within the image frame)
  const [objBox, setObjBox] = useState<{ x: number; y: number; w: number; h: number }>({
    x: 0.16,
    y: 0.1,
    w: 0.68,
    h: 0.8,
  });

  // Optional custom local callout pins (e.g. 口径 Ø68mm)
  const [extraPins, setExtraPins] = useState<ExtraCalloutPin[]>([]);
  const [newPinText, setNewPinText] = useState<string>('');

  // Embedded base64 data URL of source image so SVG->Canvas export never hits CORS taint!
  const [safeImageDataUrl, setSafeImageDataUrl] = useState<string>(sourceNode.imageUrl || '');
  const [exporting, setExporting] = useState<boolean>(false);
  const [savedNotice, setSavedNotice] = useState<string>('');
  const [previewZoom, setPreviewZoom] = useState<number>(1);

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

  // Convert source image to inline data URL for spotless SVG & Canvas raster export
  useEffect(() => {
    const src = sourceNode.imageUrl;
    if (!src) return;
    if (src.startsWith('data:')) {
      setSafeImageDataUrl(src);
      return;
    }
    let cancelled = false;
    fetch(src)
      .then((r) => r.blob())
      .then(
        (blob) =>
          new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(String(reader.result || src));
            reader.readAsDataURL(blob);
          })
      )
      .then((dataUrl) => {
        if (!cancelled) setSafeImageDataUrl(dataUrl);
      })
      .catch(() => {
        if (!cancelled) setSafeImageDataUrl(src);
      });
    return () => {
      cancelled = true;
    };
  }, [sourceNode.imageUrl]);

  // Derived factory engineering parameters
  const derivedSpecs = useMemo(() => {
    const L = clampNum(length, 1, 9999);
    const W = clampNum(width, 1, 9999);
    const H = clampNum(height, 1, 9999);
    const factorToMm = unit === 'cm' ? 10 : 1;
    const Lmm = Math.round(L * factorToMm * 10) / 10;
    const Wmm = Math.round(W * factorToMm * 10) / 10;
    const Hmm = Math.round(H * factorToMm * 10) / 10;

    // Suggested gift box inner cavity (+24mm EVA cushion for product mode)
    const suggestedBoxL = Math.ceil(Lmm + 24);
    const suggestedBoxW = Math.ceil(Wmm + 24);
    const suggestedBoxH = Math.ceil(Hmm + 20);

    // Unfolded flat sheet estimate for box mode (mm)
    const glueFlap = 15;
    const tuckAllowance = Math.max(18, Math.round(Wmm * 0.25));
    const flatW = Math.round(2 * (Lmm + Wmm) + glueFlap);
    const flatH =
      boxType === 'lid_base'
        ? Math.round(Lmm + 2 * Hmm + 40)
        : Math.round(Hmm + 2 * Wmm + 2 * tuckAllowance);
    const areaSqm = ((flatW * flatH) / 1_000_000).toFixed(3);
    const recommendedBoard =
      Math.max(Lmm, Wmm, Hmm) >= 200
        ? '1200g 灰板裱 157g 特种纸'
        : Math.max(Lmm, Wmm, Hmm) >= 120
          ? '350g 特种白卡 / 800g 裱灰板'
          : '300g 艺术卡纸（预留 3mm 出血）';

    const altUnit =
      unit === 'mm'
        ? `${(Lmm / 10).toFixed(1)}×${(Wmm / 10).toFixed(1)}×${(Hmm / 10).toFixed(1)} cm`
        : `${Lmm}×${Wmm}×${Hmm} mm`;

    const summaryText = `${labelPrefixL} ${fmtDim(L, unit)} × ${labelPrefixW} ${fmtDim(W, unit)} × ${labelPrefixH} ${fmtDim(H, unit)}（公差 ${tolerance}）`;

    return {
      L,
      W,
      H,
      Lmm,
      Wmm,
      Hmm,
      altUnit,
      suggestedBoxText: `${suggestedBoxL} × ${suggestedBoxW} × ${suggestedBoxH} mm`,
      flatSheetText: `${flatW} × ${flatH} mm（约 ${areaSqm} ㎡/个）`,
      recommendedBoard,
      summaryText,
    };
  }, [length, width, height, unit, tolerance, boxType, labelPrefixL, labelPrefixW, labelPrefixH]);

  const colors = useMemo(() => {
    if (theme === 'cad_bw') {
      return {
        pageBg: '#FFFFFF',
        frameBorder: '#1A1A1A',
        linePrimary: '#111111',
        lineSecondary: '#555555',
        dimStroke: '#222222',
        dimText: '#111111',
        creaseStroke: '#C2410C',
        accent: '#111111',
        footerBg: '#FAFAFA',
        mutedText: '#555555',
        boxFaceFront: '#FFFFFF',
        boxFaceSide: '#F7F7F7',
        boxFaceInner: '#EFEFEF',
      };
    }
    return {
      pageBg: '#FCFBF7',
      frameBorder: '#135B56',
      linePrimary: '#1A1D1C',
      lineSecondary: '#64748B',
      dimStroke: '#135B56',
      dimText: '#0E4743',
      creaseStroke: '#B58E49',
      accent: '#135B56',
      footerBg: '#F4F1EA',
      mutedText: '#626865',
      boxFaceFront: '#FFFFFF',
      boxFaceSide: '#F5F3EC',
      boxFaceInner: '#EAE6DB',
    };
  }, [theme]);

  // Image frame coordinates inside SVG (for product_overlay mode — generous white margins for crisp outside callout rulers!)
  const imgFrame = { x: 112, y: 74, w: 540, h: 520 };

  // Drag handler for product bounding box & custom pins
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
      const dyPct = (dySvg / WORK_H) * 100;
      setExtraPins((prev) =>
        prev.map((pin) => {
          if (pin.id !== d.pinId) return pin;
          if (d.kind === 'pin_target') {
            return {
              ...pin,
              ax: clampNum(d.origPin!.ax + dxPct, 4, 96),
              ay: clampNum(d.origPin!.ay + dyPct, 4, 96),
            };
          }
          return {
            ...pin,
            tx: clampNum(d.origPin!.tx + dxPct, 6, 94),
            ty: clampNum(d.origPin!.ty + dyPct, 6, 94),
          };
        })
      );
      return;
    }

    const dxNorm = dxSvg / imgFrame.w;
    const dyNorm = dySvg / imgFrame.h;
    const ob = d.origBox;

    if (d.kind === 'move') {
      const nx = clampNum(ob.x + dxNorm, 0.01, 0.99 - ob.w);
      const ny = clampNum(ob.y + dyNorm, 0.01, 0.99 - ob.h);
      setObjBox({ ...ob, x: nx, y: ny });
    } else if (d.kind === 'nw') {
      const nx = clampNum(ob.x + dxNorm, 0.01, ob.x + ob.w - 0.12);
      const ny = clampNum(ob.y + dyNorm, 0.01, ob.y + ob.h - 0.12);
      setObjBox({ x: nx, y: ny, w: ob.x + ob.w - nx, h: ob.y + ob.h - ny });
    } else if (d.kind === 'ne') {
      const nw = clampNum(ob.w + dxNorm, 0.12, 0.99 - ob.x);
      const ny = clampNum(ob.y + dyNorm, 0.01, ob.y + ob.h - 0.12);
      setObjBox({ x: ob.x, y: ny, w: nw, h: ob.y + ob.h - ny });
    } else if (d.kind === 'sw') {
      const nx = clampNum(ob.x + dxNorm, 0.01, ob.x + ob.w - 0.12);
      const nh = clampNum(ob.h + dyNorm, 0.12, 0.99 - ob.y);
      setObjBox({ x: nx, y: ob.y, w: ob.x + ob.w - nx, h: nh });
    } else if (d.kind === 'se') {
      const nw = clampNum(ob.w + dxNorm, 0.12, 0.99 - ob.x);
      const nh = clampNum(ob.h + dyNorm, 0.12, 0.99 - ob.y);
      setObjBox({ x: ob.x, y: ob.y, w: nw, h: nh });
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
        ax: 48 + (idx % 3) * 5,
        ay: 26 + idx * 14,
        tx: 13,
        ty: 20 + idx * 14,
      },
    ]);
    setNewPinText('');
  };

  /** Serialize current SVG (stripping interactive drag handles) into clean SVG string */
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

  /** Render clean SVG into high-res 2400x1720 PNG Data URL */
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
      if (!ctx) throw new Error('无法初始化画布上下文');
      ctx.fillStyle = colors.pageBg;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.scale(2, 2);
      ctx.drawImage(img, 0, 0, SVG_W, SVG_H);
      return canvas.toDataURL('image/png');
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  const buildSpecPayload = (): DimensionSpecPayload => ({
    length: derivedSpecs.L,
    width: derivedSpecs.W,
    height: derivedSpecs.H,
    unit,
    tolerance,
    materialNote,
    mode,
    boxType,
    summaryText: derivedSpecs.summaryText,
  });

  const handleApplyCanvas = async () => {
    setExporting(true);
    try {
      const pngDataUrl = await renderHighResPng();
      const titleSuffix =
        mode === 'box_blueprint'
          ? `${BOX_TYPES.find((b) => b.id === boxType)?.name || '包装结构'} ${derivedSpecs.L}×${derivedSpecs.W}×${derivedSpecs.H}${unit}`
          : `尺寸打样图 ${derivedSpecs.L}×${derivedSpecs.W}×${derivedSpecs.H}${unit}`;
      await onApplyToCanvas(pngDataUrl, `${sourceNode.title.slice(0, 10)} · ${titleSuffix}`, buildSpecPayload());
      setSavedNotice('已高清贴回画布！');
      setTimeout(() => onClose(), 450);
    } finally {
      setExporting(false);
    }
  };

  const handleDownloadPng = async () => {
    setExporting(true);
    try {
      const pngDataUrl = await renderHighResPng();
      const a = document.createElement('a');
      a.href = pngDataUrl;
      a.download = `${taskTitle.slice(0, 14)}_打样尺寸图_${derivedSpecs.L}x${derivedSpecs.W}x${derivedSpecs.H}${unit}.png`;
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
    a.download = `${taskTitle.slice(0, 14)}_打样矢量标尺图_${derivedSpecs.L}x${derivedSpecs.W}x${derivedSpecs.H}${unit}.svg`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // ==================== RENDER 3D ISOMETRIC BOX BLUEPRINT ====================
  const renderBoxBlueprint = () => {
    const isCombo = boxType === 'dieline_combo';
    const centerX = isCombo ? 330 : 580;
    const centerY = WORK_H / 2 + 28;
    const maxW = isCombo ? 350 : 580;
    const maxH = isCombo ? 410 : 470;
    const topExtra = boxType === 'tuck_box' ? 1.48 : 1.08;

    const { p, visL, visW, visH, cosA, sinA } = createIsoProjector(
      derivedSpecs.L,
      derivedSpecs.W,
      derivedSpecs.H,
      centerX,
      centerY,
      maxW,
      maxH,
      topExtra
    );

    // 8 corners of the box:
    // x in [0, visL] (front-right axis: 长), y in [0, visW] (front-left axis: 宽), z in [0, visH] (vertical: 高)
    const A = p(0, 0, 0); // front-bottom corner
    const B = p(visL, 0, 0); // right-bottom corner
    const D = p(0, visW, 0); // left-bottom corner

    const A1 = p(0, 0, visH); // front-top
    const B1 = p(visL, 0, visH); // right-top
    const C1 = p(visL, visW, visH); // back-top
    const D1 = p(0, visW, visH); // left-top

    const wall = Math.min(visL, visW) * 0.065;
    const iA1 = p(wall, wall, visH);
    const iB1 = p(visL - wall, wall, visH);
    const iC1 = p(visL - wall, visW - wall, visH);
    const iD1 = p(wall, visW - wall, visH);
    const iC0 = p(visL - wall, visW - wall, Math.max(wall, visH * 0.14));

    const pts = (arr: [number, number][]) => arr.map((pt) => `${pt[0].toFixed(1)},${pt[1].toFixed(1)}`).join(' ');

    const labelL = `${labelPrefixL} ${fmtDim(derivedSpecs.L, unit)}`;
    const labelW = `${labelPrefixW} ${fmtDim(derivedSpecs.W, unit)}`;
    const labelH = `${labelPrefixH} ${fmtDim(derivedSpecs.H, unit)}`;

    // Unit screen directions for crisp perpendicular extension lines
    const downLeft: [number, number] = [-cosA, sinA];
    const downRight: [number, number] = [cosA, sinA];
    const upLeft: [number, number] = [-cosA, -sinA];
    const upRight: [number, number] = [cosA, -sinA];

    // Tuck box open lid & dust flaps geometry (matches user reference left 1!)
    const lidRise = Math.min(visW * 0.92, visH * 0.52);
    const tongueH = Math.min(lidRise * 0.36, visH * 0.22);
    const dustH = Math.min(visW * 0.48, visH * 0.32);

    const lidBackL = D1;
    const lidBackR = C1;
    const lidTopL = p(-visW * 0.14, visW + visW * 0.12, visH + lidRise);
    const lidTopR = p(visL - visW * 0.14, visW + visW * 0.12, visH + lidRise);
    const tongueL = p(-visW * 0.08, visW + visW * 0.14, visH + lidRise + tongueH);
    const tongueR = p(visL - visW * 0.2, visW + visW * 0.14, visH + lidRise + tongueH);

    const flapLeftOut = p(-visL * 0.18, visW * 0.12, visH + dustH);
    const flapLeftBack = p(-visL * 0.1, visW * 0.88, visH + dustH * 0.85);
    const flapRightOut = p(visL + visL * 0.16, visW * 0.14, visH + dustH);
    const flapRightBack = p(visL + visL * 0.08, visW * 0.88, visH + dustH * 0.85);

    return (
      <g>
        {/* Subtle technical grid inside drawing area */}
        <defs>
          <pattern id="cad-grid-pat" width="32" height="32" patternUnits="userSpaceOnUse">
            <path
              d="M 32 0 L 0 0 0 32"
              fill="none"
              stroke={theme === 'cad_bw' ? '#F0F0F0' : '#EAE5DA'}
              strokeWidth="0.7"
            />
          </pattern>
        </defs>
        <rect x={20} y={16} width={SVG_W - 40} height={WORK_H - 28} fill="url(#cad-grid-pat)" />

        {/* 3D Box Geometry */}
        {boxType === 'tuck_box' && (
          <g stroke={colors.linePrimary} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round">
            {/* Back open top lid + rounded tuck tongue */}
            <polygon points={pts([lidBackL, lidBackR, lidTopR, lidTopL])} fill={colors.boxFaceFront} />
            <path
              d={`M ${lidTopL[0]},${lidTopL[1]} L ${tongueL[0]},${tongueL[1]} Q ${(tongueL[0] + tongueR[0]) / 2},${Math.min(tongueL[1], tongueR[1]) - 10} ${tongueR[0]},${tongueR[1]} L ${lidTopR[0]},${lidTopR[1]}`}
              fill={colors.boxFaceFront}
            />
            {/* Right dust flap (behind front wall) */}
            <polygon points={pts([B1, C1, flapRightBack, flapRightOut])} fill={colors.boxFaceSide} />
            {/* Interior visible cavity */}
            <polygon points={pts([A1, B1, C1, D1])} fill={colors.boxFaceInner} />
            {/* Inner vertical crease line */}
            <line
              x1={C1[0]}
              y1={C1[1]}
              x2={p(visL, visW, visH * 0.35)[0]}
              y2={p(visL, visW, visH * 0.35)[1]}
              stroke={colors.lineSecondary}
              strokeWidth={1.3}
            />
            {/* Left front face (W × H) */}
            <polygon points={pts([D, A, A1, D1])} fill={colors.boxFaceSide} />
            {/* Right front face (L × H) */}
            <polygon points={pts([A, B, B1, A1])} fill={colors.boxFaceFront} />
            {/* Left dust flap (foreground) */}
            <polygon points={pts([D1, A1, flapLeftOut, flapLeftBack])} fill={colors.boxFaceFront} />

            {/* Dimension callouts matching reference left box: 高 on left, 宽 bottom-left, 长 bottom-right */}
            <SvgDimLine
              p1={D}
              p2={D1}
              extDir={[-1, 0]}
              offset={58}
              label={labelH}
              showArrows={showArrows}
              strokeColor={colors.dimStroke}
              textColor={colors.dimText}
              bgFill={colors.pageBg}
            />
            <SvgDimLine
              p1={D}
              p2={A}
              extDir={downLeft}
              offset={52}
              label={labelW}
              showArrows={showArrows}
              strokeColor={colors.dimStroke}
              textColor={colors.dimText}
              bgFill={colors.pageBg}
            />
            <SvgDimLine
              p1={A}
              p2={B}
              extDir={downRight}
              offset={52}
              label={labelL}
              showArrows={showArrows}
              strokeColor={colors.dimStroke}
              textColor={colors.dimText}
              bgFill={colors.pageBg}
            />
          </g>
        )}

        {(boxType === 'lid_base' || boxType === 'vertical_sleeve' || boxType === 'dieline_combo') && (
          <g stroke={colors.linePrimary} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round">
            {/* Inner cavity */}
            <polygon points={pts([A1, B1, C1, D1])} fill={colors.boxFaceSide} />
            <polygon points={pts([iA1, iB1, iC1, iD1])} fill={colors.boxFaceInner} strokeWidth={1.6} />
            {/* Inner visible floor edges */}
            <line x1={iC1[0]} y1={iC1[1]} x2={iC0[0]} y2={iC0[1]} strokeWidth={1.4} stroke={colors.lineSecondary} />
            <line
              x1={iC0[0]}
              y1={iC0[1]}
              x2={p(wall, visW - wall, Math.max(wall, visH * 0.14))[0]}
              y2={p(wall, visW - wall, Math.max(wall, visH * 0.14))[1]}
              strokeWidth={1.2}
              stroke={colors.lineSecondary}
              strokeDasharray="5 4"
            />
            <line
              x1={iC0[0]}
              y1={iC0[1]}
              x2={p(visL - wall, wall, Math.max(wall, visH * 0.14))[0]}
              y2={p(visL - wall, wall, Math.max(wall, visH * 0.14))[1]}
              strokeWidth={1.2}
              stroke={colors.lineSecondary}
              strokeDasharray="5 4"
            />
            {/* Front-left face (W × H) */}
            <polygon points={pts([D, A, A1, D1])} fill={colors.boxFaceSide} />
            {/* Front-right face (L × H) */}
            <polygon points={pts([A, B, B1, A1])} fill={colors.boxFaceFront} />

            {/* Dimension callouts matching reference middle & right boxes:
                长 along upper-right/top-back edge, 宽 along upper-left/top-back edge, 高 along right vertical edge! */}
            <SvgDimLine
              p1={D1}
              p2={C1}
              extDir={upLeft}
              offset={54}
              label={labelL}
              showArrows={showArrows}
              strokeColor={colors.dimStroke}
              textColor={colors.dimText}
              bgFill={colors.pageBg}
            />
            <SvgDimLine
              p1={C1}
              p2={B1}
              extDir={upRight}
              offset={54}
              label={labelW}
              showArrows={showArrows}
              strokeColor={colors.dimStroke}
              textColor={colors.dimText}
              bgFill={colors.pageBg}
            />
            <SvgDimLine
              p1={B}
              p2={B1}
              extDir={[1, 0]}
              offset={58}
              label={labelH}
              showArrows={showArrows}
              strokeColor={colors.dimStroke}
              textColor={colors.dimText}
              bgFill={colors.pageBg}
            />
          </g>
        )}

        {/* Right half: Proportional 2D Flat Dieline Blueprint when dieline_combo is selected */}
        {isCombo && (() => {
          const panelX0 = 642;
          const panelY0 = 96;
          const panelMaxW = 420;
          const panelMaxH = 500;
          const L = derivedSpecs.L;
          const W = derivedSpecs.W;
          const H = derivedSpecs.H;
          const glue = Math.max(L, W) * 0.12;
          const flap = Math.min(W, Math.max(W * 0.9, H * 0.3));
          const totalW = glue + L + W + L + W;
          const totalH = flap + H + flap;
          const sc = Math.min((panelMaxW - 50) / totalW, (panelMaxH - 70) / totalH);

          const gx = panelX0 + (panelMaxW - totalW * sc) / 2;
          const gy = panelY0 + (panelMaxH - totalH * sc) / 2;
          const gw = glue * sc;
          const lw = L * sc;
          const ww = W * sc;
          const hh = H * sc;
          const fh = flap * sc;

          const x0 = gx;
          const x1 = x0 + gw;
          const x2 = x1 + lw;
          const x3 = x2 + ww;
          const x4 = x3 + lw;
          const x5 = x4 + ww;
          const yTop = gy;
          const yBody = gy + fh;
          const yBot = yBody + hh;
          const yEnd = yBot + fh;

          return (
            <g>
              <line
                x1={632}
                y1={46}
                x2={632}
                y2={WORK_H - 40}
                stroke={colors.lineSecondary}
                strokeWidth={1}
                strokeDasharray="6 6"
                opacity={0.45}
              />
              <text
                x={panelX0 + panelMaxW / 2}
                y={58}
                textAnchor="middle"
                fontSize={16}
                fontWeight={700}
                fill={colors.dimText}
              >
                平面刀模展开参考（实线裁切 · 虚线压痕）
              </text>

              {/* Glue flap */}
              <polygon
                points={`${x0 + 4},${yBody + 10} ${x1},${yBody} ${x1},${yBot} ${x0 + 4},${yBot - 10}`}
                fill="#FFFFFF"
                stroke={colors.linePrimary}
                strokeWidth={1.6}
              />
              {/* 4 Main body panels: L, W, L, W */}
              <rect x={x1} y={yBody} width={lw + ww + lw + ww} height={hh} fill="#FFFFFF" stroke={colors.linePrimary} strokeWidth={1.8} />
              {/* Top & Bottom lids on first L panel */}
              <rect x={x1} y={yTop} width={lw} height={fh} fill="#FFFFFF" stroke={colors.linePrimary} strokeWidth={1.8} />
              <rect x={x1} y={yBot} width={lw} height={fh} fill="#FFFFFF" stroke={colors.linePrimary} strokeWidth={1.8} />
              {/* Dust flaps on W panels */}
              <rect x={x2 + 2} y={yBody - fh * 0.65} width={ww - 4} height={fh * 0.65} fill="#FAFAFA" stroke={colors.linePrimary} strokeWidth={1.4} />
              <rect x={x4 + 2} y={yBody - fh * 0.65} width={ww - 4} height={fh * 0.65} fill="#FAFAFA" stroke={colors.linePrimary} strokeWidth={1.4} />
              <rect x={x2 + 2} y={yBot} width={ww - 4} height={fh * 0.65} fill="#FAFAFA" stroke={colors.linePrimary} strokeWidth={1.4} />
              <rect x={x4 + 2} y={yBot} width={ww - 4} height={fh * 0.65} fill="#FAFAFA" stroke={colors.linePrimary} strokeWidth={1.4} />

              {/* Fold crease lines (orange/gold dashed) */}
              {[x1, x2, x3, x4].map((xv, i) => (
                <line
                  key={i}
                  x1={xv}
                  y1={yBody}
                  x2={xv}
                  y2={yBot}
                  stroke={colors.creaseStroke}
                  strokeWidth={1.5}
                  strokeDasharray="6 4"
                />
              ))}
              <line x1={x1} y1={yBody} x2={x5} y2={yBody} stroke={colors.creaseStroke} strokeWidth={1.5} strokeDasharray="6 4" />
              <line x1={x1} y1={yBot} x2={x5} y2={yBot} stroke={colors.creaseStroke} strokeWidth={1.5} strokeDasharray="6 4" />

              {/* Panel center tags */}
              <text x={(x1 + x2) / 2} y={yBody + hh / 2 + 5} textAnchor="middle" fontSize={13} fill={colors.mutedText} fontWeight={600}>
                正面 {fmtDim(L, unit)}
              </text>
              <text x={(x2 + x3) / 2} y={yBody + hh / 2 + 5} textAnchor="middle" fontSize={12} fill={colors.mutedText}>
                侧 {fmtDim(W, unit)}
              </text>
              <text x={(x3 + x4) / 2} y={yBody + hh / 2 + 5} textAnchor="middle" fontSize={13} fill={colors.mutedText} fontWeight={600}>
                背面 {fmtDim(L, unit)}
              </text>
              <text x={(x4 + x5) / 2} y={yBody + hh / 2 + 5} textAnchor="middle" fontSize={12} fill={colors.mutedText}>
                侧 {fmtDim(W, unit)}
              </text>

              {/* Overall unfolded dimension callouts */}
              <SvgDimLine
                p1={[x0, yEnd]}
                p2={[x5, yEnd]}
                extDir={[0, 1]}
                offset={34}
                label={`展开宽 ${derivedSpecs.flatSheetText.split('×')[0].trim()}mm`}
                showArrows={showArrows}
                strokeColor={colors.dimStroke}
                textColor={colors.dimText}
                bgFill={colors.pageBg}
              />
              <SvgDimLine
                p1={[x5, yBody]}
                p2={[x5, yBot]}
                extDir={[1, 0]}
                offset={44}
                label={`高 ${fmtDim(H, unit)}`}
                showArrows={showArrows}
                strokeColor={colors.dimStroke}
                textColor={colors.dimText}
                bgFill={colors.pageBg}
              />
            </g>
          );
        })()}

        {/* Optional Product Reference Thumbnail inside Blueprint Top-Left */}
        {showRefThumb && safeImageDataUrl && (
          <g>
            <rect
              x={42}
              y={38}
              width={136}
              height={160}
              rx={8}
              fill="#FFFFFF"
              stroke={colors.frameBorder}
              strokeWidth={1.2}
              opacity={0.95}
            />
            <image
              href={safeImageDataUrl}
              x={50}
              y={46}
              width={120}
              height={120}
              preserveAspectRatio="xMidYMid slice"
            />
            <text
              x={110}
              y={186}
              textAnchor="middle"
              fontSize={12}
              fontWeight={600}
              fill={colors.mutedText}
            >
              关联产品外观参照
            </text>
          </g>
        )}
      </g>
    );
  };

  // ==================== RENDER PRODUCT PHOTO + ENGINEERING CALLOUTS ====================
  const renderProductOverlay = () => {
    const bx = imgFrame.x + objBox.x * imgFrame.w;
    const by = imgFrame.y + objBox.y * imgFrame.h;
    const bw = objBox.w * imgFrame.w;
    const bh = objBox.h * imgFrame.h;

    const labelL = `${labelPrefixL} ${fmtDim(derivedSpecs.L, unit)}`;
    const labelW = `${labelPrefixW} ${fmtDim(derivedSpecs.W, unit)}`;
    const labelH = `${labelPrefixH} ${fmtDim(derivedSpecs.H, unit)}`;

    // Keep dimension lines cleanly OUTSIDE the photo frame onto the crisp white engineering sheet margin!
    const bottomOffset = Math.max(46, imgFrame.y + imgFrame.h - (by + bh) + 46);
    const rightOffset = Math.max(58, imgFrame.x + imgFrame.w - (bx + bw) + 64);

    // Isometric depth indicator extending cleanly out from top-right of bounding box into white margin
    const depthStart: [number, number] = [bx + bw, by];
    const depthEndX = Math.max(bx + bw + 54, imgFrame.x + imgFrame.w + 42);
    const depthEndY = Math.max(44, by - 28);
    const depthEnd: [number, number] = [depthEndX, depthEndY];

    return (
      <g>
        {/* Subtle technical grid */}
        <defs>
          <pattern id="photo-grid-pat" width="28" height="28" patternUnits="userSpaceOnUse">
            <path
              d="M 28 0 L 0 0 0 28"
              fill="none"
              stroke={theme === 'cad_bw' ? '#F2F2F2' : '#ECE7DC'}
              strokeWidth="0.7"
            />
          </pattern>
        </defs>
        <rect x={20} y={16} width={SVG_W - 40} height={WORK_H - 28} fill="url(#photo-grid-pat)" />

        {/* Product Artwork Frame */}
        <rect
          x={imgFrame.x - 2}
          y={imgFrame.y - 2}
          width={imgFrame.w + 4}
          height={imgFrame.h + 4}
          rx={10}
          fill="#FFFFFF"
          stroke={colors.frameBorder}
          strokeWidth={1}
          strokeOpacity={0.22}
        />
        {safeImageDataUrl && (
          <image
            href={safeImageDataUrl}
            x={imgFrame.x}
            y={imgFrame.y}
            width={imgFrame.w}
            height={imgFrame.h}
            preserveAspectRatio="xMidYMid meet"
          />
        )}

        {/* Interactive Bounding Box Guide (subtle dashed silhouette box in export, draggable handles only in editor) */}
        <rect
          x={bx}
          y={by}
          width={bw}
          height={bh}
          fill="transparent"
          stroke={colors.dimStroke}
          strokeWidth={1.1}
          strokeDasharray="4 4"
          strokeOpacity={0.45}
          className="cursor-move"
          onPointerDown={(e) => {
            e.stopPropagation();
            (e.currentTarget as Element).setPointerCapture(e.pointerId);
            dragRef.current = {
              kind: 'move',
              startClientX: e.clientX,
              startClientY: e.clientY,
              origBox: { ...objBox },
            };
          }}
        />

        {/* Corner Drag Handles (stripped automatically when exporting clean PNG/SVG) */}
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
            r={7}
            fill="#135B56"
            stroke="#FFFFFF"
            strokeWidth={2.5}
            style={{ cursor: h.cursor }}
            onPointerDown={(e) => {
              e.stopPropagation();
              (e.currentTarget as Element).setPointerCapture(e.pointerId);
              dragRef.current = {
                kind: h.kind,
                startClientX: e.clientX,
                startClientY: e.clientY,
                origBox: { ...objBox },
              };
            }}
          />
        ))}

        {/* Bottom Horizontal Length Callout (长) — sits cleanly on white paper margin below photo */}
        <SvgDimLine
          p1={[bx, by + bh]}
          p2={[bx + bw, by + bh]}
          extDir={[0, 1]}
          offset={bottomOffset}
          label={labelL}
          showArrows={showArrows}
          strokeColor={colors.dimStroke}
          textColor={colors.dimText}
          bgFill={colors.pageBg}
        />

        {/* Right Vertical Height Callout (高) — sits cleanly on white paper margin right of photo */}
        <SvgDimLine
          p1={[bx + bw, by]}
          p2={[bx + bw, by + bh]}
          extDir={[1, 0]}
          offset={rightOffset}
          label={labelH}
          showArrows={showArrows}
          strokeColor={colors.dimStroke}
          textColor={colors.dimText}
          bgFill={colors.pageBg}
        />

        {/* Optional 3rd Dimension Depth/Width Callout (宽/厚) */}
        {showDepthOnPhoto && (
          <g>
            {/* White halo + Isometric depth reference ray */}
            <line
              x1={depthStart[0]}
              y1={depthStart[1]}
              x2={depthEnd[0]}
              y2={depthEnd[1]}
              stroke={colors.pageBg}
              strokeWidth={3.6}
              strokeOpacity={0.75}
            />
            <line
              x1={depthStart[0]}
              y1={depthStart[1]}
              x2={depthEnd[0]}
              y2={depthEnd[1]}
              stroke={colors.dimStroke}
              strokeWidth={1.6}
              strokeDasharray="7 5"
            />
            <circle cx={depthStart[0]} cy={depthStart[1]} r={3.5} fill={colors.dimStroke} stroke={colors.pageBg} strokeWidth={1.2} />
            <circle cx={depthEnd[0]} cy={depthEnd[1]} r={3.2} fill={colors.dimStroke} />
            <line
              x1={depthEnd[0]}
              y1={depthEnd[1]}
              x2={depthEnd[0] + 18}
              y2={depthEnd[1]}
              stroke={colors.dimStroke}
              strokeWidth={1.35}
            />
            <rect
              x={depthEnd[0] + 16}
              y={depthEnd[1] - 15}
              width={Math.max(82, labelW.length * 13 + 18)}
              height={28}
              rx={5}
              fill={colors.pageBg}
              stroke={colors.dimStroke}
              strokeWidth={1.2}
            />
            <text
              x={depthEnd[0] + 16 + Math.max(82, labelW.length * 13 + 18) / 2}
              y={depthEnd[1] + 5}
              textAnchor="middle"
              fontSize={16}
              fontWeight={700}
              fill={colors.dimText}
              fontFamily="'Noto Sans SC', 'Microsoft YaHei', sans-serif"
            >
              {labelW}
            </text>
          </g>
        )}

        {/* Right Side Auto-Derived Factory Parameter Box */}
        <g>
          <rect
            x={948}
            y={58}
            width={216}
            height={232}
            rx={10}
            fill={colors.footerBg}
            stroke={colors.frameBorder}
            strokeWidth={1.2}
          />
          <text x={964} y={86} fontSize={14} fontWeight={700} fill={colors.dimText}>
            打样参数摘要
          </text>
          <line x1={964} y1={96} x2={1148} y2={96} stroke={colors.frameBorder} strokeOpacity={0.25} />
          <text x={964} y={118} fontSize={12.5} fill={colors.mutedText}>
            成品规格：
          </text>
          <text x={964} y={138} fontSize={13.5} fontWeight={700} fill={colors.linePrimary}>
            {`${derivedSpecs.L} × ${derivedSpecs.W} × ${derivedSpecs.H} ${unit}`}
          </text>
          <text x={964} y={157} fontSize={11.5} fill={colors.mutedText}>
            {`换算：${derivedSpecs.altUnit}`}
          </text>
          <text x={964} y={182} fontSize={12.5} fill={colors.mutedText}>
            公差标准：{tolerance}
          </text>
          <text x={964} y={208} fontSize={12} fill={colors.mutedText}>
            建议配套礼盒内径：
          </text>
          <text x={964} y={228} fontSize={12.5} fontWeight={600} fill={colors.dimText}>
            {derivedSpecs.suggestedBoxText}
          </text>
          <text x={964} y={252} fontSize={11} fill={colors.mutedText}>
            （已含 ±12mm EVA 内托余量）
          </text>
          <text x={964} y={274} fontSize={11} fill={colors.mutedText}>
            比例：工程标注示意
          </text>
        </g>

        {/* Custom Local Part Dimension Leader Pins */}
        {extraPins.map((pin) => {
          const ax = (pin.ax / 100) * SVG_W;
          const ay = (pin.ay / 100) * WORK_H;
          const tx = (pin.tx / 100) * SVG_W;
          const ty = (pin.ty / 100) * WORK_H;
          const pw = Math.max(88, pin.label.length * 13 + 22);
          return (
            <g key={pin.id}>
              <polyline
                points={`${ax},${ay} ${(ax + tx) / 2},${ty} ${tx},${ty}`}
                fill="none"
                stroke={colors.creaseStroke}
                strokeWidth={1.6}
                strokeDasharray="6 4"
              />
              <circle
                cx={ax}
                cy={ay}
                r={5.5}
                fill={colors.creaseStroke}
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
                    origBox: objBox,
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
                    origBox: objBox,
                    origPin: { ...pin },
                  };
                }}
              >
                <rect
                  x={tx - pw / 2}
                  y={ty - 15}
                  width={pw}
                  height={30}
                  rx={6}
                  fill="#FFFFFF"
                  stroke={colors.creaseStroke}
                  strokeWidth={1.5}
                />
                <text
                  x={tx}
                  y={ty + 5}
                  textAnchor="middle"
                  fontSize={14}
                  fontWeight={700}
                  fill={colors.linePrimary}
                >
                  {pin.label}
                </text>
              </g>
            </g>
          );
        })}
      </g>
    );
  };

  const todayStr = new Date().toISOString().slice(0, 10);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[3px] flex items-center justify-center p-3 md:p-5"
      onClick={onClose}
    >
      <div
        className="bg-[#FAF8F4] rounded-2xl border border-black/15 w-full max-w-[1280px] max-h-[94vh] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar */}
        <div className="px-5 py-3.5 bg-white border-b border-black/[0.07] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-[#E9F3F1] text-[#135B56] flex items-center justify-center">
              <Ruler className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-[#1A1D1C]">
                打样尺寸标注工作台（长 × 宽 × 高工程标尺图）
              </h3>
              <p className="text-[11px] text-[#7A7F7C]">
                输入精确长宽高自动推导打样参数，实时绘制清晰不乱码的虚线标尺标注图，支持 PNG / 矢量 SVG / 同步生成打样工艺单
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
          <div className="w-full lg:w-[345px] shrink-0 bg-white border-b lg:border-b-0 lg:border-r border-black/[0.07] p-4 overflow-y-auto space-y-4">
            {/* Mode Switch */}
            <div>
              <div className="text-[11px] font-semibold text-[#545956] mb-1.5">1. 选择标注图纸类型</div>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#F3F1EB]">
                <button
                  type="button"
                  onClick={() => setMode('product_overlay')}
                  className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
                    mode === 'product_overlay'
                      ? 'bg-white text-[#135B56] shadow-xs'
                      : 'text-[#6E7370] hover:text-[#1A1D1C]'
                  }`}
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  产品实图标注
                </button>
                <button
                  type="button"
                  onClick={() => setMode('box_blueprint')}
                  className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
                    mode === 'box_blueprint'
                      ? 'bg-white text-[#135B56] shadow-xs'
                      : 'text-[#6E7370] hover:text-[#1A1D1C]'
                  }`}
                >
                  <Box className="w-3.5 h-3.5" />
                  3D 盒型工程线稿
                </button>
              </div>
            </div>

            {/* Box Structure Selector when in box_blueprint mode */}
            {mode === 'box_blueprint' && (
              <div>
                <div className="text-[11px] font-semibold text-[#545956] mb-1.5">包装盒型结构</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {BOX_TYPES.map((bt) => (
                    <button
                      key={bt.id}
                      type="button"
                      onClick={() => setBoxType(bt.id)}
                      className={`p-2 rounded-xl border text-left cursor-pointer transition-all ${
                        boxType === bt.id
                          ? 'border-[#135B56] bg-[#E9F3F1]/70 text-[#135B56]'
                          : 'border-black/10 hover:border-black/25 text-[#1A1D1C]'
                      }`}
                    >
                      <div className="text-[11.5px] font-semibold">{bt.name}</div>
                      <div className="text-[10px] text-[#7A7F7C] mt-0.5 leading-tight">{bt.desc}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* L / W / H Numeric Inputs + Unit */}
            <div className="space-y-2.5 rounded-xl bg-[#FAF8F4] border border-black/[0.06] p-3">
              <div className="flex items-center justify-between">
                <span className="text-[11.5px] font-bold text-[#1A1D1C]">2. 输入精确长宽高</span>
                <div className="inline-flex rounded-lg bg-white border border-black/10 p-0.5 text-[11px]">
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
                  <label className="block text-[10.5px] font-medium text-[#6E7370] mb-1">
                    {labelPrefixL} ({unit})
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={9999}
                    step="any"
                    value={length}
                    onChange={(e) => setLength(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-black/15 text-xs font-mono font-bold text-[#1A1D1C] focus:outline-none focus:border-[#135B56]"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-medium text-[#6E7370] mb-1">
                    {labelPrefixW} ({unit})
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={9999}
                    step="any"
                    value={width}
                    onChange={(e) => setWidth(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-black/15 text-xs font-mono font-bold text-[#1A1D1C] focus:outline-none focus:border-[#135B56]"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-medium text-[#6E7370] mb-1">
                    {labelPrefixH} ({unit})
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={9999}
                    step="any"
                    value={height}
                    onChange={(e) => setHeight(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-black/15 text-xs font-mono font-bold text-[#1A1D1C] focus:outline-none focus:border-[#135B56]"
                  />
                </div>
              </div>

              {/* Quick cultural product presets */}
              <div className="flex flex-wrap gap-1 pt-0.5">
                {DIMENSION_PRESETS.map((pr) => (
                  <button
                    key={pr.label}
                    type="button"
                    onClick={() => {
                      setMode(pr.mode);
                      if (pr.boxType) setBoxType(pr.boxType);
                      setLength(pr.L);
                      setWidth(pr.W);
                      setHeight(pr.H);
                      setUnit(pr.unit);
                      setTolerance(pr.tolerance);
                      setMaterialNote(pr.note);
                    }}
                    className="px-2 py-0.5 rounded-md bg-white border border-black/10 hover:border-[#135B56] hover:text-[#135B56] text-[10px] text-[#545956] cursor-pointer transition-colors"
                  >
                    {pr.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Auto-Computed Engineering Parameters */}
            <div className="rounded-xl bg-[#E9F3F1]/60 border border-[#135B56]/15 p-3 space-y-1.5 text-[11px]">
              <div className="font-bold text-[#135B56]">自动推导打样参数</div>
              <div className="flex justify-between text-[#1A1D1C]">
                <span className="text-[#545956]">规格换算：</span>
                <span className="font-mono font-semibold">{derivedSpecs.altUnit}</span>
              </div>
              {mode === 'product_overlay' ? (
                <div className="flex justify-between text-[#1A1D1C]">
                  <span className="text-[#545956]">建议内盒尺寸：</span>
                  <span className="font-mono font-semibold">{derivedSpecs.suggestedBoxText}</span>
                </div>
              ) : (
                <>
                  <div className="flex justify-between text-[#1A1D1C]">
                    <span className="text-[#545956]">展开纸张参考：</span>
                    <span className="font-mono font-semibold">{derivedSpecs.flatSheetText}</span>
                  </div>
                  <div className="text-[#545956]">
                    推荐材质：<span className="text-[#1A1D1C] font-medium">{derivedSpecs.recommendedBoard}</span>
                  </div>
                </>
              )}
            </div>

            {/* Tolerance & Craft Note */}
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-[#545956] mb-1">公差标准</label>
                  <select
                    value={tolerance}
                    onChange={(e) => setTolerance(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-black/15 text-xs bg-white focus:outline-none focus:border-[#135B56]"
                  >
                    <option value="±0.2 mm">±0.2 mm（金属/饰品）</option>
                    <option value="±0.5 mm">±0.5 mm（陶瓷/树脂）</option>
                    <option value="±1.0 mm">±1.0 mm（礼盒/纸品）</option>
                    <option value="±2.0 mm">±2.0 mm（布艺/大件）</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#545956] mb-1">图纸视觉风格</label>
                  <select
                    value={theme}
                    onChange={(e) => setTheme(e.target.value as BlueprintTheme)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-black/15 text-xs bg-white focus:outline-none focus:border-[#135B56]"
                  >
                    <option value="cad_bw">黑白工程线稿（发厂直打）</option>
                    <option value="boyun_editorial">青金提案标注版</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#545956] mb-1">
                  材质与工艺备注（同步印入图纸标题栏）
                </label>
                <input
                  type="text"
                  value={materialNote}
                  onChange={(e) => setMaterialNote(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-black/15 text-xs focus:outline-none focus:border-[#135B56]"
                />
              </div>

              {/* Axis Label Customization + Toggles */}
              <div className="grid grid-cols-3 gap-1.5">
                <input
                  type="text"
                  value={labelPrefixL}
                  onChange={(e) => setLabelPrefixL(e.target.value)}
                  title="长轴标注名称（可改为 口径/横宽 等）"
                  className="px-2 py-1 rounded-lg border border-black/10 text-[11px] text-center"
                />
                <input
                  type="text"
                  value={labelPrefixW}
                  onChange={(e) => setLabelPrefixW(e.target.value)}
                  title="宽轴标注名称（可改为 进深/厚度 等）"
                  className="px-2 py-1 rounded-lg border border-black/10 text-[11px] text-center"
                />
                <input
                  type="text"
                  value={labelPrefixH}
                  onChange={(e) => setLabelPrefixH(e.target.value)}
                  title="高轴标注名称（可改为 总高/通高 等）"
                  className="px-2 py-1 rounded-lg border border-black/10 text-[11px] text-center"
                />
              </div>

              <div className="flex flex-wrap gap-x-4 gap-y-1.5 pt-0.5 text-[11px] text-[#545956]">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showArrows}
                    onChange={(e) => setShowArrows(e.target.checked)}
                    className="accent-[#135B56]"
                  />
                  标尺端点箭头
                </label>
                {mode === 'product_overlay' ? (
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showDepthOnPhoto}
                      onChange={(e) => setShowDepthOnPhoto(e.target.checked)}
                      className="accent-[#135B56]"
                    />
                    显示三维厚度/宽标注
                  </label>
                ) : (
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showRefThumb}
                      onChange={(e) => setShowRefThumb(e.target.checked)}
                      className="accent-[#135B56]"
                    />
                    左上角嵌入产品外观参照
                  </label>
                )}
              </div>
            </div>

            {/* Extra local dimension callout pins (for product overlay mode) */}
            {mode === 'product_overlay' && (
              <div className="space-y-2 pt-2 border-t border-black/[0.06]">
                <div className="text-[11px] font-semibold text-[#545956]">
                  局部细部标注（如口径、盖高、壁厚）
                </div>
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
                    placeholder="如：口径 Ø68mm / 盖高 62mm"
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
                  <div className="space-y-1">
                    {extraPins.map((pin) => (
                      <div
                        key={pin.id}
                        className="flex items-center justify-between px-2.5 py-1 rounded-lg bg-[#FAF8F4] border border-black/[0.06] text-[11px]"
                      >
                        <span className="font-medium text-[#1A1D1C]">{pin.label}</span>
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
            )}
          </div>

          {/* Right Live Interactive CAD / Engineering Preview */}
          <div
            onWheel={(e) => {
              if (!e.ctrlKey && Math.abs(e.deltaY) < 4) return;
              if (e.ctrlKey || mode === 'box_blueprint') {
                e.preventDefault();
                setPreviewZoom((z) => Math.max(0.6, Math.min(2.4, Number((z * (e.deltaY < 0 ? 1.12 : 1 / 1.12)).toFixed(2)))));
              }
            }}
            className="flex-1 min-w-0 bg-[#ECE9E2] p-4 flex flex-col items-center justify-center overflow-auto"
          >
            <div className="mb-2 w-full max-w-[860px] flex flex-wrap items-center justify-between gap-2">
              {mode === 'product_overlay' ? (
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/90 border border-black/10 text-[11px] text-[#545956] shadow-2xs">
                  <Move className="w-3 h-3 text-[#135B56]" />
                  拖动图中四个绿色角点对齐器物边缘，长/宽/高虚线标尺实时自动跟随
                </div>
              ) : (
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/90 border border-black/10 text-[11px] text-[#545956] shadow-2xs">
                  <Box className="w-3 h-3 text-[#135B56]" />
                  修改左侧长/宽/高数值，3D 等轴线稿与标注比例实时同步更新
                </div>
              )}
              <div className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded-lg bg-white/95 border border-black/10 shadow-2xs">
                <button
                  type="button"
                  title="缩小预览"
                  disabled={previewZoom <= 0.6}
                  onClick={() => setPreviewZoom((z) => Math.max(0.6, Number((z - 0.2).toFixed(2))))}
                  className="w-6 h-6 rounded hover:bg-[#F4F3EF] flex items-center justify-center text-[#545956] disabled:opacity-35 cursor-pointer"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="重置 100%"
                  onClick={() => setPreviewZoom(1)}
                  className="px-1.5 h-6 rounded hover:bg-[#F4F3EF] text-[11px] font-mono font-semibold text-[#1A1D1C] min-w-[44px] cursor-pointer"
                >
                  {Math.round(previewZoom * 100)}%
                </button>
                <button
                  type="button"
                  title="放大预览"
                  disabled={previewZoom >= 2.4}
                  onClick={() => setPreviewZoom((z) => Math.min(2.4, Number((z + 0.2).toFixed(2))))}
                  className="w-6 h-6 rounded hover:bg-[#F4F3EF] flex items-center justify-center text-[#545956] disabled:opacity-35 cursor-pointer"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                {previewZoom !== 1 && (
                  <button
                    type="button"
                    title="还原"
                    onClick={() => setPreviewZoom(1)}
                    className="w-6 h-6 rounded hover:bg-[#F4F3EF] flex items-center justify-center text-[#135B56] cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>

            <div
              style={{ width: `${Math.round(860 * previewZoom)}px`, maxWidth: previewZoom <= 1 ? '100%' : 'none' }}
              className="bg-white rounded-xl shadow-[0_14px_38px_rgba(26,29,28,0.14)] border border-black/10 overflow-hidden transition-[width] duration-150"
            >
              <svg
                ref={svgRef}
                viewBox={`0 0 ${SVG_W} ${SVG_H}`}
                className="w-full h-auto block select-none"
                onPointerMove={handleSvgPointerMove}
                onPointerUp={handleSvgPointerUp}
                onPointerLeave={handleSvgPointerUp}
              >
                {/* Page Background */}
                <rect x={0} y={0} width={SVG_W} height={SVG_H} fill={colors.pageBg} />

                {/* Outer Engineering Drawing Border */}
                <rect
                  x={18}
                  y={16}
                  width={SVG_W - 36}
                  height={SVG_H - 32}
                  fill="none"
                  stroke={colors.frameBorder}
                  strokeWidth={2}
                />

                {/* Main Drawing Area */}
                {mode === 'box_blueprint' ? renderBoxBlueprint() : renderProductOverlay()}

                {/* Bottom Engineering Title Block (GB-style factory proofing bar) */}
                <g>
                  <rect
                    x={18}
                    y={SVG_H - FOOTER_H - 16}
                    width={SVG_W - 36}
                    height={FOOTER_H}
                    fill={colors.footerBg}
                    stroke={colors.frameBorder}
                    strokeWidth={1.6}
                  />
                  {/* Column dividers */}
                  <line x1={385} y1={SVG_H - FOOTER_H - 16} x2={385} y2={SVG_H - 16} stroke={colors.frameBorder} strokeWidth={1.2} />
                  <line x1={820} y1={SVG_H - FOOTER_H - 16} x2={820} y2={SVG_H - 16} stroke={colors.frameBorder} strokeWidth={1.2} />
                  <line x1={385} y1={SVG_H - FOOTER_H / 2 - 16} x2={SVG_W - 18} y2={SVG_H - FOOTER_H / 2 - 16} stroke={colors.frameBorder} strokeWidth={1} strokeOpacity={0.5} />

                  {/* Col 1: Project & Museum */}
                  <text x={36} y={SVG_H - FOOTER_H + 14} fontSize={12} fill={colors.mutedText}>
                    博韵云创 · 工厂打样尺寸标注图
                  </text>
                  <text x={36} y={SVG_H - FOOTER_H + 44} fontSize={18} fontWeight={700} fill={colors.linePrimary}>
                    {(taskTitle || sourceNode.title).slice(0, 18)}
                  </text>
                  <text x={36} y={SVG_H - FOOTER_H + 74} fontSize={13} fill={colors.mutedText}>
                    {`${museum || '博物馆文创项目'} · 设计师 ${designerName}`}
                  </text>

                  {/* Col 2 Top: Exact L x W x H */}
                  <text x={402} y={SVG_H - FOOTER_H + 16} fontSize={12} fill={colors.mutedText}>
                    标注尺寸（长 × 宽 × 高）
                  </text>
                  <text x={402} y={SVG_H - FOOTER_H + 34} fontSize={16} fontWeight={700} fill={colors.dimText}>
                    {`${derivedSpecs.L} × ${derivedSpecs.W} × ${derivedSpecs.H} ${unit}  （公差 ${tolerance}）`}
                  </text>

                  {/* Col 2 Bottom: Material & Craft */}
                  <text x={402} y={SVG_H - FOOTER_H + 62} fontSize={12} fill={colors.mutedText}>
                    材质与工艺说明
                  </text>
                  <text x={402} y={SVG_H - FOOTER_H + 84} fontSize={12.5} fontWeight={600} fill={colors.linePrimary}>
                    {materialNote.length > 26 ? `${materialNote.slice(0, 26)}…` : materialNote}
                  </text>

                  {/* Col 3 Top: Derived Packaging / Sheet Spec */}
                  <text x={838} y={SVG_H - FOOTER_H + 16} fontSize={12} fill={colors.mutedText}>
                    {mode === 'box_blueprint' ? '预估展开尺寸' : '建议配套礼盒内径'}
                  </text>
                  <text x={838} y={SVG_H - FOOTER_H + 35} fontSize={14} fontWeight={700} fill={colors.linePrimary}>
                    {mode === 'box_blueprint'
                      ? derivedSpecs.flatSheetText.split('（')[0]
                      : derivedSpecs.suggestedBoxText}
                  </text>

                  {/* Col 3 Bottom: Unit / Date / Disclaimer */}
                  <text x={838} y={SVG_H - FOOTER_H + 62} fontSize={12} fill={colors.mutedText}>
                    单位：{unit.toUpperCase()} · 日期：{todayStr}
                  </text>
                  <text x={838} y={SVG_H - FOOTER_H + 84} fontSize={11.5} fill={colors.mutedText}>
                    开模前须以工厂首样实测为准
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
                onGenerateProofingSpec(buildSpecPayload());
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#135B56]/30 bg-[#E9F3F1]/70 hover:bg-[#E9F3F1] text-[#135B56] text-xs font-semibold cursor-pointer"
            >
              <ClipboardList className="w-3.5 h-3.5" />
              按此尺寸生成 AI 打样工艺单
            </button>

            {onGenerateAiByDimensions && (
              <button
                type="button"
                onClick={() => {
                  onGenerateAiByDimensions(
                    buildSpecPayload(),
                    mode === 'box_blueprint' ? 'packaging' : 'multiview'
                  );
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-black/12 bg-[#FAF8F4] hover:border-[#135B56] hover:text-[#135B56] text-[#1A1D1C] text-xs font-medium cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#B58E49]" />
                {mode === 'box_blueprint' ? '按此比例 AI 生成礼盒效果图' : '按此比例 AI 生成同源三视图'}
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
              贴回画布（打样标注图）
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
