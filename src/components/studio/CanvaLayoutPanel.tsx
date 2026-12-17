import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Canvas,
  FabricImage,
  FabricObject,
  Group,
  IText,
  Line,
  Rect,
  Shadow,
  Textbox,
  filters,
} from 'fabric';
import { writePsd, type Layer as PsdLayer, type Psd } from 'ag-psd';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Download,
  Eraser,
  Image as ImageIcon,
  Layers,
  LayoutTemplate,
  Loader2,
  Palette,
  Redo2,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Sparkles,
  Stamp,
  Trash2,
  Type,
  Undo2,
  Upload,
} from 'lucide-react';
import { api } from '../../api';
import type { DesignTask } from '../../types';

interface CanvaLayoutPanelProps {
  task: DesignTask;
  initialImageUrl: string;
  initialTitle: string;
  reviewOnlyMode: boolean;
  onSaveBackToProject: (newImageUrl: string, title: string) => void;
  onNotify: (msg: string) => void;
}

type TemplateKey = 'ecommerce_square' | 'museum_proposal' | 'packaging_face' | 'social_poster';
type RailTab = 'templates' | 'images' | 'elements' | 'backdrop';

interface TemplateSpec {
  id: TemplateKey;
  label: string;
  ratioLabel: string;
  width: number;
  height: number;
  bg: string;
  desc: string;
}

type NamedFabricObject = FabricObject & {
  __layerName?: string;
  __origSrc?: string;
  __cutoutApplied?: boolean;
  __retouch?: { brightness: number; contrast: number; saturation: number };
};

const TEMPLATES: TemplateSpec[] = [
  {
    id: 'ecommerce_square',
    label: '电商主图 · 宣发海报',
    ratioLabel: '1:1',
    width: 800,
    height: 800,
    bg: '#F7F3EA',
    desc: '居中主图 + 馆藏标题 + 朱红印章与色标',
  },
  {
    id: 'museum_proposal',
    label: '馆藏送审提案板',
    ratioLabel: '16:9',
    width: 960,
    height: 540,
    bg: '#FAF8F3',
    desc: '左侧主图展示 + 右侧文物溯源与工艺参数栏',
  },
  {
    id: 'packaging_face',
    label: '包装盒面烫金排版',
    ratioLabel: '1:1',
    width: 800,
    height: 800,
    bg: '#162825',
    desc: '深青礼盒底色 + 双线烫金框 + 纹样居中文案',
  },
  {
    id: 'social_poster',
    label: '社媒竖版海报',
    ratioLabel: '3:4',
    width: 660,
    height: 880,
    bg: '#F3EEE4',
    desc: '小红书 / 公众号竖版大图 + 底部留白文案区',
  },
];

const BG_PRESETS = [
  { name: '宣纸暖白', color: '#F7F3EA' },
  { name: '素瓷米白', color: '#FAF8F3' },
  { name: '天青淡釉', color: '#E8F0ED' },
  { name: '暗金墨绿', color: '#162825' },
  { name: '玄墨黑金', color: '#1C1B19' },
  { name: '纯白无影', color: '#FFFFFF' },
];

const FONT_PRESETS = [
  { label: '宋体 / 国风衬线', value: '"Songti SC", "STSong", "Noto Serif SC", Georgia, serif' },
  { label: '黑体 / 现代无衬线', value: '"PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif' },
  { label: '楷体 / 题跋手书', value: '"Kaiti SC", "STKaiti", "KaiTi", serif' },
];

/**
 * Edge-connected flood-fill studio backdrop remover with soft boundary feathering.
 * Preserves interior white porcelain highlights while turning outer backdrop cleanly transparent.
 */
function removeStudioBackdropToDataUrl(source: HTMLImageElement | HTMLCanvasElement): string {
  const srcW = source instanceof HTMLImageElement ? source.naturalWidth || source.width : source.width;
  const srcH = source instanceof HTMLImageElement ? source.naturalHeight || source.height : source.height;
  const maxDim = 1536;
  const scale = Math.min(1, maxDim / Math.max(srcW || 1, srcH || 1));
  const w = Math.max(1, Math.round(srcW * scale));
  const h = Math.max(1, Math.round(srcH * scale));

  const cvs = document.createElement('canvas');
  cvs.width = w;
  cvs.height = h;
  const ctx = cvs.getContext('2d', { willReadFrequently: true });
  if (!ctx) return '';
  ctx.drawImage(source, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  // Sample average corner backdrop color
  const samplePts = [
    [1, 1],
    [w - 2, 1],
    [1, h - 2],
    [w - 2, h - 2],
  ];
  let br = 0;
  let bg = 0;
  let bb = 0;
  for (const [sx, sy] of samplePts) {
    const idx = (Math.max(0, sy) * w + Math.max(0, sx)) * 4;
    br += data[idx];
    bg += data[idx + 1];
    bb += data[idx + 2];
  }
  br /= samplePts.length;
  bg /= samplePts.length;
  bb /= samplePts.length;

  const isBgLike = (idx: number, tol: number): boolean => {
    const a = data[idx + 3];
    if (a < 20) return true;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const dist = Math.hypot(r - br, g - bg, b - bb);
    // Also tolerate pure white/near-white studio backdrop even if corners have subtle vignette
    const nearWhite = r > 236 && g > 236 && b > 234 && Math.max(r, g, b) - Math.min(r, g, b) < 22;
    return dist <= tol || nearWhite;
  };

  const visited = new Uint8Array(w * h);
  const removed = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;

  const pushIfBg = (x: number, y: number) => {
    const pos = y * w + x;
    if (visited[pos]) return;
    if (isBgLike(pos * 4, 42)) {
      visited[pos] = 1;
      removed[pos] = 1;
      queue[tail++] = pos;
    }
  };

  for (let x = 0; x < w; x++) {
    pushIfBg(x, 0);
    pushIfBg(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    pushIfBg(0, y);
    pushIfBg(w - 1, y);
  }

  while (head < tail) {
    const pos = queue[head++];
    const x = pos % w;
    const y = (pos - x) / w;
    if (x > 0) pushIfBg(x - 1, y);
    if (x < w - 1) pushIfBg(x + 1, y);
    if (y > 0) pushIfBg(x, y - 1);
    if (y < h - 1) pushIfBg(x, y + 1);
  }

  // Clear flood-filled backdrop pixels
  for (let i = 0; i < w * h; i++) {
    if (removed[i]) {
      data[i * 4 + 3] = 0;
    }
  }

  // Soft 1-pixel anti-alias edge feathering to prevent jagged white halos on dark boxes
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const pos = y * w + x;
      if (removed[pos]) continue;
      let bgNeighbors = 0;
      if (removed[pos - 1]) bgNeighbors++;
      if (removed[pos + 1]) bgNeighbors++;
      if (removed[pos - w]) bgNeighbors++;
      if (removed[pos + w]) bgNeighbors++;
      if (bgNeighbors > 0) {
        const idx = pos * 4;
        const dist = Math.hypot(data[idx] - br, data[idx + 1] - bg, data[idx + 2] - bb);
        if (dist < 72) {
          const factor = Math.max(0.18, Math.min(1, (dist - 22) / 50));
          data[idx + 3] = Math.round(data[idx + 3] * factor);
        }
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return cvs.toDataURL('image/png');
}

function getLayerDisplayName(obj: NamedFabricObject, index: number): string {
  if (obj.__layerName) return obj.__layerName;
  if (obj instanceof IText || obj instanceof Textbox) {
    const snippet = String(obj.text || '').replace(/\s+/g, ' ').trim().slice(0, 14);
    return snippet ? `文字 · ${snippet}` : `文字图层 ${index + 1}`;
  }
  if (obj instanceof FabricImage) return `图片图层 ${index + 1}`;
  if (obj instanceof Group) return `组合元素 ${index + 1}`;
  if (obj instanceof Rect) return `矩形 / 边框 ${index + 1}`;
  if (obj instanceof Line) return `分割线 ${index + 1}`;
  return `图层 ${index + 1}`;
}

export const CanvaLayoutPanel: React.FC<CanvaLayoutPanelProps> = ({
  task,
  initialImageUrl,
  initialTitle,
  reviewOnlyMode,
  onSaveBackToProject,
  onNotify,
}) => {
  const projectImages = useMemo(() => {
    const list: { id: string; label: string; tag: string; url: string }[] = [];
    const seen = new Set<string>();
    const add = (id: string, label: string, tag: string, url?: string) => {
      if (!url || seen.has(url)) return;
      seen.add(url);
      list.push({ id, label, tag, url });
    };
    if (initialImageUrl) add('active', initialTitle || '当前画布图', '当前图', initialImageUrl);
    const master = task.concepts?.find((c) => c.isMaster) || task.concepts?.[0];
    if (master?.image) add('master', master.title || '主方案', '主方案', master.image);
    if (task.artifactImage) add('artifact', task.artifactName || '文物原图', '原图', task.artifactImage);
    if (task.lineartImage) add('lineart', '提取轮廓线稿', '线稿', task.lineartImage);
    if (task.multiviewImage) add('mv', '同源三视图', '三视图', task.multiviewImage);
    if (task.packagingImage) add('pkg', '包装礼盒方案', '包装', task.packagingImage);
    (task.concepts || []).forEach((c, idx) => {
      if (c.image) add(`c-${c.id}-${idx}`, c.title || `方案 #${idx + 1}`, c.styleTag || '方案', c.image);
    });
    return list;
  }, [task, initialImageUrl, initialTitle]);

  const paletteColors = useMemo(() => {
    const raw = (task.consistency?.colorPalette || [])
      .map((item) => (typeof item === 'string' ? item : item?.hex))
      .filter((hex): hex is string => Boolean(hex));
    return raw.length > 0 ? raw : ['#135B56', '#C8A35F', '#8F3227', '#2D302E', '#EFECE5'];
  }, [task.consistency?.colorPalette]);

  const [activeTemplate, setActiveTemplate] = useState<TemplateKey>('ecommerce_square');
  const [railTab, setRailTab] = useState<RailTab>('templates');
  const [canvasBg, setCanvasBg] = useState<string>('#F7F3EA');
  const [sealText, setSealText] = useState<string>('博韵监制');

  // Active object inspector state
  const [selectedKind, setSelectedKind] = useState<'none' | 'text' | 'image' | 'object'>('none');
  const [selColor, setSelColor] = useState<string>('#1A1D1C');
  const [selFontSize, setSelFontSize] = useState<number>(36);
  const [selFontFamily, setSelFontFamily] = useState<string>(FONT_PRESETS[0].value);
  const [selOpacity, setSelOpacity] = useState<number>(100);
  const [imgBrightness, setImgBrightness] = useState<number>(0);
  const [imgContrast, setImgContrast] = useState<number>(0);
  const [imgSaturation, setImgSaturation] = useState<number>(0);
  const [imgCutoutApplied, setImgCutoutApplied] = useState<boolean>(false);
  const [removingBg, setRemovingBg] = useState<boolean>(false);
  const [showRetouchPopover, setShowRetouchPopover] = useState<boolean>(false);

  const [saving, setSaving] = useState(false);
  const [exportingPsd, setExportingPsd] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [buildingTemplate, setBuildingTemplate] = useState(false);
  const [scaleZoom, setScaleZoom] = useState(0.72);

  const canvasElRef = useRef<HTMLCanvasElement | null>(null);
  const fabricRef = useRef<Canvas | null>(null);
  const stageWrapRef = useRef<HTMLDivElement | null>(null);
  const localUploadRef = useRef<HTMLInputElement | null>(null);
  const templateRunIdRef = useRef<number>(0);

  // 25-step Undo/Redo stack for Fabric.js Layout Canvas (Ctrl+Z / Ctrl+Shift+Z)
  const historyRef = useRef<string[]>([]);
  const historyIdxRef = useRef<number>(-1);
  const restoringHistoryRef = useRef<boolean>(false);
  const [histFlags, setHistFlags] = useState({ canUndo: false, canRedo: false });

  const syncHistFlags = useCallback(() => {
    setHistFlags({
      canUndo: historyIdxRef.current > 0,
      canRedo: historyIdxRef.current >= 0 && historyIdxRef.current < historyRef.current.length - 1,
    });
  }, []);

  const recordCanvasHistory = useCallback(() => {
    const c = fabricRef.current;
    if (!c || restoringHistoryRef.current) return;
    try {
      const snap = JSON.stringify(c.toJSON());
      if (historyIdxRef.current >= 0 && historyRef.current[historyIdxRef.current] === snap) return;
      const next = historyRef.current.slice(0, historyIdxRef.current + 1);
      next.push(snap);
      if (next.length > 26) next.shift();
      historyRef.current = next;
      historyIdxRef.current = next.length - 1;
      syncHistFlags();
    } catch {
      // ignore serialization edge cases
    }
  }, [syncHistFlags]);

  const restoreCanvasHistoryAt = useCallback(
    async (targetIdx: number) => {
      const c = fabricRef.current;
      if (!c || targetIdx < 0 || targetIdx >= historyRef.current.length) return;
      restoringHistoryRef.current = true;
      try {
        await c.loadFromJSON(JSON.parse(historyRef.current[targetIdx]));
        c.requestRenderAll();
        historyIdxRef.current = targetIdx;
        syncHistFlags();
        setSelectedKind('none');
        setShowRetouchPopover(false);
      } finally {
        restoringHistoryRef.current = false;
      }
    },
    [syncHistFlags]
  );

  const handleLayoutUndo = useCallback(() => {
    if (historyIdxRef.current > 0) {
      void restoreCanvasHistoryAt(historyIdxRef.current - 1);
      onNotify('已撤销精修画布上一步操作');
    }
  }, [restoreCanvasHistoryAt, onNotify]);

  const handleLayoutRedo = useCallback(() => {
    if (historyIdxRef.current < historyRef.current.length - 1) {
      void restoreCanvasHistoryAt(historyIdxRef.current + 1);
      onNotify('已重做精修画布操作');
    }
  }, [restoreCanvasHistoryAt, onNotify]);

  const currentSpec = useMemo(
    () => TEMPLATES.find((t) => t.id === activeTemplate) || TEMPLATES[0],
    [activeTemplate]
  );

  const recomputeStageFit = useCallback(() => {
    const wrap = stageWrapRef.current;
    if (!wrap) return;
    const availW = Math.max(320, wrap.clientWidth - 64);
    const availH = Math.max(280, wrap.clientHeight - 64);
    const ratio = Math.min(availW / currentSpec.width, availH / currentSpec.height, 1);
    setScaleZoom(Number(Math.max(0.32, ratio).toFixed(3)));
  }, [currentSpec.width, currentSpec.height]);

  useEffect(() => {
    recomputeStageFit();
    const wrap = stageWrapRef.current;
    if (!wrap || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => recomputeStageFit());
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [recomputeStageFit]);

  const syncSelectionState = useCallback(() => {
    const c = fabricRef.current;
    if (!c) return;
    const active = c.getActiveObject() as NamedFabricObject | null;
    if (!active) {
      setSelectedKind('none');
      setShowRetouchPopover(false);
      return;
    }
    setSelOpacity(Math.round((active.opacity ?? 1) * 100));
    if (active instanceof IText || active instanceof Textbox) {
      setSelectedKind('text');
      setShowRetouchPopover(false);
      setSelColor(typeof active.fill === 'string' ? active.fill : '#1A1D1C');
      setSelFontSize(Math.round(Number(active.fontSize || 32)));
      setSelFontFamily(String(active.fontFamily || FONT_PRESETS[0].value));
    } else if (active instanceof FabricImage) {
      setSelectedKind('image');
      const imgMeta = active as unknown as NamedFabricObject;
      const r = imgMeta.__retouch || { brightness: 0, contrast: 0, saturation: 0 };
      setImgBrightness(r.brightness);
      setImgContrast(r.contrast);
      setImgSaturation(r.saturation);
      setImgCutoutApplied(Boolean(imgMeta.__cutoutApplied));
    } else {
      setSelectedKind('object');
      setShowRetouchPopover(false);
    }
  }, []);

  const loadImageObject = useCallback(async (url: string, layerName?: string): Promise<FabricImage | null> => {
    try {
      const img = await FabricImage.fromURL(url, { crossOrigin: 'anonymous' });
      const named = img as NamedFabricObject;
      named.__layerName = layerName || '产品图';
      named.__origSrc = url;
      named.__cutoutApplied = false;
      named.__retouch = { brightness: 0, contrast: 0, saturation: 0 };
      return img;
    } catch {
      return null;
    }
  }, []);

  const createSealGroup = useCallback((text: string, left: number, top: number) => {
    const clean = (text || '博韵监制').trim().slice(0, 4);
    const line1 = clean.length >= 2 ? clean.slice(0, 2) : clean;
    const line2 = clean.length > 2 ? clean.slice(2, 4) : '';
    const box = new Rect({
      left: 0,
      top: 0,
      width: 58,
      height: 58,
      rx: 6,
      ry: 6,
      fill: '#9E2A22',
      stroke: '#F7F3EA',
      strokeWidth: 1.5,
      originX: 'left',
      originY: 'top',
    });
    const inner = new Rect({
      left: 4,
      top: 4,
      width: 50,
      height: 50,
      rx: 3,
      ry: 3,
      fill: 'transparent',
      stroke: 'rgba(255,247,236,0.75)',
      strokeWidth: 1,
      originX: 'left',
      originY: 'top',
    });
    const label = new IText(line2 ? `${line1}\n${line2}` : line1, {
      left: 29,
      top: 29,
      originX: 'center',
      originY: 'center',
      fontSize: 17,
      lineHeight: 1.08,
      fontWeight: 700,
      fontFamily: FONT_PRESETS[0].value,
      fill: '#FFF8F0',
      textAlign: 'center',
    });
    const grp = new Group([box, inner, label], {
      left,
      top,
      originX: 'left',
      originY: 'top',
    }) as NamedFabricObject;
    grp.__layerName = `朱红印章 · ${clean}`;
    return grp;
  }, []);

  const applyTemplate = useCallback(
    async (tplId: TemplateKey) => {
      const c = fabricRef.current;
      if (!c) return;
      const runId = ++templateRunIdRef.current;
      const isStale = () => runId !== templateRunIdRef.current || !fabricRef.current;
      const spec = TEMPLATES.find((t) => t.id === tplId) || TEMPLATES[0];
      restoringHistoryRef.current = true;
      setBuildingTemplate(true);
      setActiveTemplate(tplId);
      setCanvasBg(spec.bg);
      setSelectedKind('none');
      setShowRetouchPopover(false);

      c.clear();
      c.setDimensions({ width: spec.width, height: spec.height });
      c.backgroundColor = spec.bg;

      const isDark = spec.id === 'packaging_face';
      const inkPrimary = isDark ? '#F6EBD4' : '#1E201E';
      const inkMuted = isDark ? '#C5B89B' : '#6A6E6B';
      const accentGold = isDark ? '#D4AF6A' : '#B58E49';

      const mainTitle = (task.title || '博物馆联名文创设计').split('·')[0].trim();
      const subMeta = [task.museum, task.dynasty, task.category].filter(Boolean).join(' · ');
      const primaryUrl = initialImageUrl || projectImages[0]?.url || '';
      const secondaryUrl =
        projectImages.find((p) => p.url !== primaryUrl && (p.tag === '原图' || p.tag === '线稿'))?.url || '';

      const addNamed = (obj: FabricObject, name: string) => {
        (obj as NamedFabricObject).__layerName = name;
        c.add(obj);
      };

      addNamed(
        new Rect({
          left: 24,
          top: 24,
          width: spec.width - 48,
          height: spec.height - 48,
          fill: 'transparent',
          stroke: accentGold,
          strokeWidth: isDark ? 1.8 : 1.1,
          opacity: isDark ? 0.85 : 0.45,
          originX: 'left',
          originY: 'top',
        }),
        '外框装饰线'
      );

      if (spec.id === 'packaging_face') {
        addNamed(
          new Rect({
            left: 34,
            top: 34,
            width: spec.width - 68,
            height: spec.height - 68,
            fill: 'transparent',
            stroke: accentGold,
            strokeWidth: 0.9,
            opacity: 0.55,
            originX: 'left',
            originY: 'top',
          }),
          '烫金内框线'
        );
      }

      if (spec.id === 'ecommerce_square') {
        addNamed(
          new IText((task.museum || '馆藏联名文创').toUpperCase(), {
            left: 52,
            top: 46,
            fontSize: 15,
            charSpacing: 160,
            fill: accentGold,
            fontFamily: FONT_PRESETS[1].value,
            fontWeight: 600,
            originX: 'left',
            originY: 'top',
          }),
          '顶部馆名眉标'
        );

        if (primaryUrl) {
          const hero = await loadImageObject(primaryUrl, '主视觉产品图');
          if (isStale()) return;
          if (hero) {
            const sc = Math.min(540 / (hero.width || 1), 440 / (hero.height || 1));
            hero.set({
              scaleX: sc,
              scaleY: sc,
              left: spec.width / 2,
              top: 308,
              originX: 'center',
              originY: 'center',
              shadow: new Shadow({ color: 'rgba(26,24,20,0.16)', blur: 28, offsetY: 12 }),
            });
            c.add(hero);
          }
        }

        addNamed(
          new Line([52, 566, spec.width - 52, 566], {
            stroke: accentGold,
            strokeWidth: 1,
            opacity: 0.5,
            originX: 'left',
            originY: 'top',
          }),
          '金色分割线'
        );

        addNamed(
          new Textbox(mainTitle, {
            left: 52,
            top: 588,
            width: 580,
            fontSize: 38,
            fontWeight: 700,
            fill: inkPrimary,
            fontFamily: FONT_PRESETS[0].value,
            originX: 'left',
            originY: 'top',
          }),
          '文创主标题'
        );
        addNamed(
          new Textbox(subMeta || '馆藏器型与纹样当代文创转译', {
            left: 52,
            top: 644,
            width: 580,
            fontSize: 16,
            fill: inkMuted,
            fontFamily: FONT_PRESETS[1].value,
            originX: 'left',
            originY: 'top',
          }),
          '副标题说明'
        );

        const swatches = paletteColors.slice(0, 5).map(
          (hex, idx) =>
            new Rect({
              left: idx * 34,
              top: 0,
              width: 24,
              height: 24,
              rx: 6,
              ry: 6,
              fill: hex,
              stroke: 'rgba(0,0,0,0.12)',
              strokeWidth: 1,
              originX: 'left',
              originY: 'top',
            })
        );
        addNamed(
          new Group(swatches, { left: 52, top: 696, originX: 'left', originY: 'top' }),
          '锁定文物色卡条'
        );

        c.add(createSealGroup(sealText, spec.width - 114, 596));
      } else if (spec.id === 'museum_proposal') {
        if (primaryUrl) {
          const hero = await loadImageObject(primaryUrl, '送审主视觉产品图');
          if (isStale()) return;
          if (hero) {
            const sc = Math.min(470 / (hero.width || 1), 420 / (hero.height || 1));
            hero.set({
              scaleX: sc,
              scaleY: sc,
              left: 280,
              top: spec.height / 2,
              originX: 'center',
              originY: 'center',
              shadow: new Shadow({ color: 'rgba(26,24,20,0.14)', blur: 24, offsetY: 10 }),
            });
            c.add(hero);
          }
        }

        addNamed(
          new IText('文创深化送审提案板', {
            left: 550,
            top: 56,
            fontSize: 13,
            charSpacing: 180,
            fill: accentGold,
            fontWeight: 700,
            fontFamily: FONT_PRESETS[1].value,
            originX: 'left',
            originY: 'top',
          }),
          '提案板眉标'
        );
        addNamed(
          new Textbox(mainTitle, {
            left: 550,
            top: 86,
            width: 355,
            fontSize: 30,
            fontWeight: 700,
            fill: inkPrimary,
            fontFamily: FONT_PRESETS[0].value,
            originX: 'left',
            originY: 'top',
          }),
          '提案主标题'
        );
        addNamed(
          new Textbox(
            `馆藏出处：${task.museum || '博物馆馆藏'}\n朝代器型：${task.dynasty || '传统器物'} · ${task.artifactName || ''}\n工艺材质：${(task.materials || []).slice(0, 3).join(' / ') || '精选工艺材质'}`,
            {
              left: 550,
              top: 170,
              width: 350,
              fontSize: 14,
              lineHeight: 1.65,
              fill: inkMuted,
              fontFamily: FONT_PRESETS[1].value,
              originX: 'left',
              originY: 'top',
            }
          ),
          '文物溯源与工艺参数'
        );

        if (secondaryUrl) {
          const thumb = await loadImageObject(secondaryUrl, '文物原图/线稿对照');
          if (thumb) {
            const sc = Math.min(132 / (thumb.width || 1), 132 / (thumb.height || 1));
            thumb.set({
              scaleX: sc,
              scaleY: sc,
              left: 616,
              top: 375,
              originX: 'center',
              originY: 'center',
            });
            c.add(thumb);
          }
        }

        const swatches = paletteColors.slice(0, 5).map(
          (hex, idx) =>
            new Rect({
              left: idx * 34,
              top: 0,
              width: 24,
              height: 44,
              rx: 5,
              ry: 5,
              fill: hex,
              stroke: 'rgba(0,0,0,0.1)',
              strokeWidth: 1,
              originX: 'left',
              originY: 'top',
            })
        );
        addNamed(
          new Group(swatches, { left: 710, top: 356, originX: 'left', originY: 'top' }),
          '锁定文物色卡条'
        );
        c.add(createSealGroup(sealText, spec.width - 108, 434));
      } else if (spec.id === 'packaging_face') {
        addNamed(
          new IText(task.museum || '博物院联名臻品', {
            left: spec.width / 2,
            top: 66,
            fontSize: 15,
            charSpacing: 240,
            fill: accentGold,
            fontFamily: FONT_PRESETS[0].value,
            originX: 'center',
            originY: 'top',
          }),
          '礼盒顶部馆名'
        );
        if (primaryUrl) {
          const hero = await loadImageObject(primaryUrl, '礼盒居中主图');
          if (isStale()) return;
          if (hero) {
            const sc = Math.min(430 / (hero.width || 1), 400 / (hero.height || 1));
            hero.set({
              scaleX: sc,
              scaleY: sc,
              left: spec.width / 2,
              top: 340,
              originX: 'center',
              originY: 'center',
              shadow: new Shadow({ color: 'rgba(0,0,0,0.45)', blur: 32, offsetY: 14 }),
            });
            c.add(hero);
          }
        }
        addNamed(
          new Textbox(mainTitle, {
            left: spec.width / 2,
            top: 582,
            width: 620,
            fontSize: 40,
            fontWeight: 700,
            fill: inkPrimary,
            textAlign: 'center',
            fontFamily: FONT_PRESETS[0].value,
            originX: 'center',
            originY: 'top',
          }),
          '礼盒烫金主标题'
        );
        addNamed(
          new IText(subMeta || '非遗工艺 · 典藏礼盒', {
            left: spec.width / 2,
            top: 644,
            fontSize: 15,
            charSpacing: 140,
            fill: inkMuted,
            fontFamily: FONT_PRESETS[1].value,
            originX: 'center',
            originY: 'top',
          }),
          '礼盒副标题'
        );
        c.add(createSealGroup(sealText, spec.width / 2 - 29, 686));
      } else {
        if (primaryUrl) {
          const hero = await loadImageObject(primaryUrl, '竖版主视觉图');
          if (isStale()) return;
          if (hero) {
            const sc = Math.min(548 / (hero.width || 1), 548 / (hero.height || 1));
            hero.set({
              scaleX: sc,
              scaleY: sc,
              left: spec.width / 2,
              top: 326,
              originX: 'center',
              originY: 'center',
              shadow: new Shadow({ color: 'rgba(26,24,20,0.16)', blur: 26, offsetY: 12 }),
            });
            c.add(hero);
          }
        }
        addNamed(
          new Textbox(mainTitle, {
            left: 52,
            top: 646,
            width: 470,
            fontSize: 34,
            fontWeight: 700,
            fill: inkPrimary,
            fontFamily: FONT_PRESETS[0].value,
            originX: 'left',
            originY: 'top',
          }),
          '海报主标题'
        );
        addNamed(
          new Textbox(subMeta || '博物馆文物灵感 · 当代生活美学', {
            left: 52,
            top: 704,
            width: 460,
            fontSize: 15,
            fill: inkMuted,
            fontFamily: FONT_PRESETS[1].value,
            originX: 'left',
            originY: 'top',
          }),
          '海报副标题'
        );
        const swatches = paletteColors.slice(0, 5).map(
          (hex, idx) =>
            new Rect({
              left: idx * 32,
              top: 0,
              width: 22,
              height: 22,
              rx: 11,
              ry: 11,
              fill: hex,
              originX: 'left',
              originY: 'top',
            })
        );
        addNamed(
          new Group(swatches, { left: 52, top: 760, originX: 'left', originY: 'top' }),
          '配色色点'
        );
        c.add(createSealGroup(sealText, spec.width - 112, 652));
      }

      if (isStale()) return;
      c.requestRenderAll();
      setBuildingTemplate(false);
      restoringHistoryRef.current = false;
      // Capture clean single baseline snapshot after template finishes building
      setTimeout(() => recordCanvasHistory(), 60);
    },
    [
      task.title,
      task.museum,
      task.dynasty,
      task.category,
      task.artifactName,
      task.materials,
      initialImageUrl,
      projectImages,
      paletteColors,
      sealText,
      loadImageObject,
      createSealGroup,
    ]
  );

  useEffect(() => {
    const el = canvasElRef.current;
    if (!el) return;

    const c = new Canvas(el, {
      width: 800,
      height: 800,
      backgroundColor: '#F7F3EA',
      preserveObjectStacking: true,
      selectionColor: 'rgba(19, 91, 86, 0.12)',
      selectionBorderColor: '#135B56',
      selectionLineWidth: 1.5,
    });
    fabricRef.current = c;

    c.on('selection:created', syncSelectionState);
    c.on('selection:updated', syncSelectionState);
    c.on('selection:cleared', () => {
      setSelectedKind('none');
      setShowRetouchPopover(false);
    });
    c.on('object:modified', recordCanvasHistory);
    c.on('object:added', () => {
      if (!restoringHistoryRef.current) recordCanvasHistory();
    });
    c.on('object:removed', () => {
      if (!restoringHistoryRef.current) recordCanvasHistory();
    });

    void applyTemplate('ecommerce_square');

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      const active = c.getActiveObject();
      if ((active instanceof IText || active instanceof Textbox) && active.isEditing) return;

      if (e.ctrlKey || e.metaKey) {
        const k = e.key.toLowerCase();
        if (k === 'z' && !e.shiftKey) {
          e.preventDefault();
          handleLayoutUndo();
          return;
        }
        if ((k === 'z' && e.shiftKey) || k === 'y') {
          e.preventDefault();
          handleLayoutRedo();
          return;
        }
      }
      if (!active) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        c.remove(active);
        c.discardActiveObject();
        c.requestRenderAll();
        setSelectedKind('none');
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      fabricRef.current = null;
      void c.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ==================== LIGHTWEIGHT PS RETOUCHING (Brightness / Contrast / Saturation / Smart Cutout) ====================
  const applyImageRetouchFilters = (nextB: number, nextC: number, nextS: number) => {
    const c = fabricRef.current;
    const active = c?.getActiveObject();
    if (!c || !(active instanceof FabricImage)) return;

    const named = active as NamedFabricObject;
    named.__retouch = { brightness: nextB, contrast: nextC, saturation: nextS };

    const nextFilters = [];
    if (nextB !== 0) nextFilters.push(new filters.Brightness({ brightness: nextB / 100 }));
    if (nextC !== 0) nextFilters.push(new filters.Contrast({ contrast: nextC / 100 }));
    if (nextS !== 0) nextFilters.push(new filters.Saturation({ saturation: nextS / 100 }));

    active.filters = nextFilters;
    active.applyFilters();
    c.requestRenderAll();
  };

  const handleToggleCutoutBackdrop = async () => {
    const c = fabricRef.current;
    const active = c?.getActiveObject();
    if (!c || !(active instanceof FabricImage) || removingBg) return;
    const named = active as NamedFabricObject;

    setRemovingBg(true);
    try {
      if (named.__cutoutApplied && named.__origSrc) {
        // Restore original image smoothly keeping position/scale/rotation/filters
        await active.setSrc(named.__origSrc, { crossOrigin: 'anonymous' });
        named.__cutoutApplied = false;
        active.applyFilters();
        c.requestRenderAll();
        setImgCutoutApplied(false);
        onNotify('已还原图片原始背景');
      } else {
        const el = active.getElement();
        if (el instanceof HTMLImageElement || el instanceof HTMLCanvasElement) {
          const prevW = active.width || 1;
          const prevScaleX = active.scaleX || 1;
          const prevScaleY = active.scaleY || 1;
          const cutoutDataUrl = removeStudioBackdropToDataUrl(el);
          if (cutoutDataUrl) {
            await active.setSrc(cutoutDataUrl, { crossOrigin: 'anonymous' });
            const ratio = prevW / (active.width || prevW);
            active.set({ scaleX: prevScaleX * ratio, scaleY: prevScaleY * ratio });
            named.__cutoutApplied = true;
            active.applyFilters();
            c.requestRenderAll();
            setImgCutoutApplied(true);
            onNotify('已本地一键去除纯色/白底背景（已保留器物内部高光）');
          }
        }
      }
    } catch (err) {
      onNotify(err instanceof Error ? `去白底失败：${err.message}` : '去白底失败');
    } finally {
      setRemovingBg(false);
    }
  };

  const addImageToCanvas = async (url: string, label?: string) => {
    const c = fabricRef.current;
    if (!c || !url) return;
    const img = await loadImageObject(url, label || '置入图片');
    if (!img) {
      onNotify(`载入图片失败：${label || '素材'}`);
      return;
    }
    const maxDim = Math.min(c.getWidth(), c.getHeight()) * 0.48;
    const sc = Math.min(maxDim / (img.width || 1), maxDim / (img.height || 1));
    img.set({
      scaleX: sc,
      scaleY: sc,
      left: c.getWidth() / 2,
      top: c.getHeight() / 2,
      originX: 'center',
      originY: 'center',
      shadow: new Shadow({ color: 'rgba(0,0,0,0.14)', blur: 18, offsetY: 8 }),
    });
    c.add(img);
    c.setActiveObject(img);
    c.requestRenderAll();
    syncSelectionState();
  };

  const handleLocalUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        void addImageToCanvas(reader.result, file.name.replace(/\.[^.]+$/, ''));
      }
    };
    reader.readAsDataURL(file);
  };

  const addTextNode = (preset: 'heading' | 'subtitle' | 'spec') => {
    const c = fabricRef.current;
    if (!c) return;
    const isDark = canvasBg === '#162825' || canvasBg === '#1C1B19';
    const textMap = {
      heading: { name: '国风主标题', text: (task.title || '博韵文创主题').split('·')[0], size: 40, weight: 700, font: FONT_PRESETS[0].value },
      subtitle: { name: '馆藏副标题', text: `${task.museum || '博物馆'} · ${task.dynasty || '馆藏联名'}`, size: 20, weight: 500, font: FONT_PRESETS[1].value },
      spec: { name: '工艺材质说明', text: `材质工艺：${(task.materials || ['高温陶瓷', '古法描金']).slice(0, 3).join(' / ')}`, size: 16, weight: 400, font: FONT_PRESETS[1].value },
    }[preset];

    const node = new Textbox(textMap.text, {
      left: c.getWidth() / 2,
      top: c.getHeight() / 2,
      width: Math.min(420, c.getWidth() - 100),
      fontSize: textMap.size,
      fontWeight: textMap.weight,
      fontFamily: textMap.font,
      fill: isDark ? '#F6EBD4' : '#1E201E',
      originX: 'center',
      originY: 'center',
    }) as NamedFabricObject;
    node.__layerName = textMap.name;
    c.add(node);
    c.setActiveObject(node);
    c.requestRenderAll();
    syncSelectionState();
  };

  const addSealNode = () => {
    const c = fabricRef.current;
    if (!c) return;
    const grp = createSealGroup(sealText, c.getWidth() - 130, c.getHeight() - 130);
    c.add(grp);
    c.setActiveObject(grp);
    c.requestRenderAll();
    syncSelectionState();
  };

  const addPaletteStripNode = () => {
    const c = fabricRef.current;
    if (!c) return;
    const chips = paletteColors.slice(0, 5).map(
      (hex, i) =>
        new Rect({
          left: i * 36,
          top: 0,
          width: 28,
          height: 28,
          rx: 6,
          ry: 6,
          fill: hex,
          stroke: 'rgba(0,0,0,0.14)',
          strokeWidth: 1,
          originX: 'left',
          originY: 'top',
        })
    );
    const grp = new Group(chips, {
      left: 64,
      top: c.getHeight() - 92,
      originX: 'left',
      originY: 'top',
    }) as NamedFabricObject;
    grp.__layerName = '锁定色卡条';
    c.add(grp);
    c.setActiveObject(grp);
    c.requestRenderAll();
    syncSelectionState();
  };

  const addGoldBorderNode = () => {
    const c = fabricRef.current;
    if (!c) return;
    const rect = new Rect({
      left: 36,
      top: 36,
      width: c.getWidth() - 72,
      height: c.getHeight() - 72,
      fill: 'transparent',
      stroke: '#C8A35F',
      strokeWidth: 2,
      originX: 'left',
      originY: 'top',
    }) as NamedFabricObject;
    rect.__layerName = '烫金装饰线框';
    c.add(rect);
    c.setActiveObject(rect);
    c.requestRenderAll();
    syncSelectionState();
  };

  const updateActiveObject = (fn: (obj: FabricObject) => void) => {
    const c = fabricRef.current;
    if (!c) return;
    const obj = c.getActiveObject();
    if (!obj) return;
    fn(obj);
    c.requestRenderAll();
    syncSelectionState();
  };

  const handleDuplicateSelected = async () => {
    const c = fabricRef.current;
    if (!c) return;
    const active = c.getActiveObject() as NamedFabricObject | null;
    if (!active) return;
    const cloned = (await active.clone()) as NamedFabricObject;
    cloned.__layerName = active.__layerName ? `${active.__layerName} 副本` : undefined;
    cloned.__origSrc = active.__origSrc;
    cloned.__cutoutApplied = active.__cutoutApplied;
    cloned.__retouch = active.__retouch ? { ...active.__retouch } : undefined;
    cloned.set({
      left: (active.left || 0) + 24,
      top: (active.top || 0) + 24,
    });
    c.add(cloned);
    c.setActiveObject(cloned);
    c.requestRenderAll();
    syncSelectionState();
  };

  const handleDeleteSelected = () => {
    const c = fabricRef.current;
    if (!c) return;
    const active = c.getActiveObject();
    if (!active) return;
    c.remove(active);
    c.discardActiveObject();
    c.requestRenderAll();
    setSelectedKind('none');
  };

  const handleChangeBg = (color: string) => {
    const c = fabricRef.current;
    if (!c) return;
    setCanvasBg(color);
    c.backgroundColor = color;
    c.requestRenderAll();
    recordCanvasHistory();
  };

  const exportHighResDataUrl = (): string | null => {
    const c = fabricRef.current;
    if (!c) return null;
    c.discardActiveObject();
    c.requestRenderAll();
    return c.toDataURL({ format: 'png', multiplier: 2 });
  };

  const handleDownloadPng = () => {
    const dataUrl = exportHighResDataUrl();
    if (!dataUrl) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${(task.title || '文创排版').slice(0, 20)}-${currentSpec.label}.png`;
    a.click();
    onNotify('已导出 2x 高清排版 PNG 图片');
  };

  // ==================== TRUE MULTI-LAYER .PSD EXPORT (Every object = real Photoshop layer!) ====================
  const handleDownloadLayeredPsd = async () => {
    const c = fabricRef.current;
    if (!c || exportingPsd) return;
    setExportingPsd(true);
    try {
      c.discardActiveObject();
      c.requestRenderAll();

      const mult = 2;
      const outW = Math.round(c.getWidth() * mult);
      const outH = Math.round(c.getHeight() * mult);

      // Composite preview canvas (full rendered artboard)
      const compositeCanvas = c.toCanvasElement(mult);

      const objs = c.getObjects() as NamedFabricObject[];
      const origVis = objs.map((o) => o.visible !== false);
      const origBg = c.backgroundColor;

      const psdLayers: PsdLayer[] = [];

      // 1. Solid background layer
      const bgCanvas = document.createElement('canvas');
      bgCanvas.width = outW;
      bgCanvas.height = outH;
      const bgCtx = bgCanvas.getContext('2d');
      if (bgCtx) {
        bgCtx.fillStyle = typeof origBg === 'string' && origBg ? origBg : '#FFFFFF';
        bgCtx.fillRect(0, 0, outW, outH);
      }
      psdLayers.push({
        name: `背景底色 (${typeof origBg === 'string' ? origBg : '透明'})`,
        canvas: bgCanvas,
        left: 0,
        top: 0,
      });

      // 2. Render each Fabric object into its own transparent layer preserving exact position, rotation, shadow & filters
      c.backgroundColor = '';
      for (let i = 0; i < objs.length; i++) {
        if (!origVis[i]) continue;
        objs.forEach((o, j) => {
          o.visible = j === i;
        });
        c.renderAll();
        const layerCanvas = c.toCanvasElement(mult);
        psdLayers.push({
          name: getLayerDisplayName(objs[i], i),
          canvas: layerCanvas,
          left: 0,
          top: 0,
          opacity: 1,
        });
      }

      // Restore canvas state immediately
      objs.forEach((o, i) => {
        o.visible = origVis[i];
      });
      c.backgroundColor = origBg;
      c.renderAll();

      const psd: Psd = {
        width: outW,
        height: outH,
        channels: 3,
        bitsPerChannel: 8,
        colorMode: 3,
        canvas: compositeCanvas,
        imageResources: {
          resolutionInfo: {
            horizontalResolution: 300,
            horizontalResolutionUnit: 'PPI',
            widthUnit: 'Inches',
            verticalResolution: 300,
            verticalResolutionUnit: 'PPI',
            heightUnit: 'Inches',
          },
        },
        children: psdLayers,
      };

      const buffer = writePsd(psd);
      const blob = new Blob([buffer], { type: 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(task.title || '文创精修排版').slice(0, 20)}-${currentSpec.label}-分层.psd`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 3000);
      onNotify(`已导出真分层 .PSD（共 ${psdLayers.length} 个独立可编辑图层，300 DPI），可直接用本地 Photoshop 打开`);
    } catch (err) {
      onNotify(err instanceof Error ? `导出分层 PSD 失败：${err.message}` : '导出分层 PSD 失败');
    } finally {
      setExportingPsd(false);
    }
  };

  const handleSaveBack = async () => {
    if (reviewOnlyMode) {
      onNotify('当前为只读审阅模式，无法回传覆盖设计师项目');
      return;
    }
    const dataUrl = exportHighResDataUrl();
    if (!dataUrl) return;
    setSaving(true);
    try {
      const uploaded = await api.uploadDataUrl(dataUrl, `studio-layout-${Date.now()}.png`);
      onSaveBackToProject(uploaded.url, `${currentSpec.label}（排版定稿）`);
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 2600);
      onNotify(`已将「${currentSpec.label}」高清图回传保存为项目新版本`);
    } catch (err) {
      onNotify(err instanceof Error ? `回传保存失败：${err.message}` : '回传保存失败');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="h-full w-full flex flex-col bg-[#F4F3EF]">
      {/* Top Action & Contextual Retouch Toolbar */}
      <div className="shrink-0 h-12 px-3 bg-white border-b border-[#1A1D1C]/[0.07] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#135B56]/10 text-[#135B56] text-[11px] font-semibold shrink-0">
            <LayoutTemplate className="w-3.5 h-3.5" />
            精修与排版画布
          </span>
          <div className="flex items-center gap-0.5 border border-[#1A1D1C]/10 rounded-lg p-0.5 bg-[#FAF8F4] shrink-0">
            <button
              type="button"
              disabled={!histFlags.canUndo}
              title="撤销 (Ctrl+Z)"
              onClick={handleLayoutUndo}
              className="p-1 rounded hover:bg-black/5 text-[#4C514E] cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={!histFlags.canRedo}
              title="重做 (Ctrl+Shift+Z)"
              onClick={handleLayoutRedo}
              className="p-1 rounded hover:bg-black/5 text-[#4C514E] cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>
          <span className="text-[11px] text-[#868B87] hidden xl:inline shrink-0">
            {currentSpec.width} × {currentSpec.height} · 私有化开源引擎
          </span>

          {/* Contextual inspector when an element is selected */}
          {selectedKind !== 'none' && (
            <div className="flex items-center gap-1.5 pl-2 ml-1 border-l border-[#1A1D1C]/10">
              {selectedKind === 'image' && (
                <>
                  <button
                    type="button"
                    disabled={removingBg}
                    onClick={() => void handleToggleCutoutBackdrop()}
                    title="智能边缘漫水抠除纯白/浅灰背景，保留器物高光，可随时还原"
                    className={`inline-flex items-center gap-1 h-7 px-2 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                      imgCutoutApplied
                        ? 'bg-[#135B56] text-white'
                        : 'bg-[#FAF8F4] border border-[#1A1D1C]/12 text-[#1A1D1C] hover:border-[#135B56]'
                    }`}
                  >
                    {removingBg ? <Loader2 className="w-3 h-3 animate-spin" /> : <Eraser className="w-3 h-3" />}
                    {imgCutoutApplied ? '还原背景' : '一键去白底'}
                  </button>

                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setShowRetouchPopover((v) => !v)}
                      className={`inline-flex items-center gap-1 h-7 px-2 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                        showRetouchPopover || imgBrightness !== 0 || imgContrast !== 0 || imgSaturation !== 0
                          ? 'bg-[#E9F3F1] text-[#135B56] border border-[#135B56]/30'
                          : 'bg-[#FAF8F4] border border-[#1A1D1C]/12 text-[#1A1D1C] hover:border-[#135B56]'
                      }`}
                    >
                      <SlidersHorizontal className="w-3 h-3" />
                      调色
                    </button>
                    {showRetouchPopover && (
                      <div className="absolute left-0 top-9 z-50 w-[230px] rounded-xl bg-white border border-black/[0.1] shadow-[0_12px_32px_rgba(0,0,0,0.14)] p-3 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold text-[#1A1D1C]">本地实时调色</span>
                          <button
                            type="button"
                            onClick={() => {
                              setImgBrightness(0);
                              setImgContrast(0);
                              setImgSaturation(0);
                              applyImageRetouchFilters(0, 0, 0);
                            }}
                            className="inline-flex items-center gap-0.5 text-[10.5px] text-[#6E7370] hover:text-[#135B56] cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            重置
                          </button>
                        </div>
                        {[
                          {
                            label: '亮度',
                            val: imgBrightness,
                            onChange: (v: number) => {
                              setImgBrightness(v);
                              applyImageRetouchFilters(v, imgContrast, imgSaturation);
                            },
                          },
                          {
                            label: '对比度',
                            val: imgContrast,
                            onChange: (v: number) => {
                              setImgContrast(v);
                              applyImageRetouchFilters(imgBrightness, v, imgSaturation);
                            },
                          },
                          {
                            label: '饱和度',
                            val: imgSaturation,
                            onChange: (v: number) => {
                              setImgSaturation(v);
                              applyImageRetouchFilters(imgBrightness, imgContrast, v);
                            },
                          },
                        ].map((ctrl) => (
                          <div key={ctrl.label} className="space-y-1">
                            <div className="flex justify-between text-[10.5px] text-[#545956]">
                              <span>{ctrl.label}</span>
                              <span className="font-mono">{ctrl.val > 0 ? `+${ctrl.val}` : ctrl.val}</span>
                            </div>
                            <input
                              type="range"
                              min={-60}
                              max={60}
                              value={ctrl.val}
                              onChange={(e) => ctrl.onChange(Number(e.target.value))}
                              className="w-full accent-[#135B56] cursor-pointer"
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}

              {selectedKind === 'text' && (
                <>
                  <select
                    value={selFontFamily}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelFontFamily(val);
                      updateActiveObject((o) => o.set({ fontFamily: val }));
                    }}
                    className="h-7 px-1.5 rounded-md border border-[#1A1D1C]/12 bg-[#FAF8F4] text-[11px] text-[#1A1D1C] outline-none"
                  >
                    {FONT_PRESETS.map((f) => (
                      <option key={f.label} value={f.value}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                  <div className="flex items-center border border-[#1A1D1C]/12 rounded-md bg-[#FAF8F4] h-7">
                    <button
                      type="button"
                      onClick={() => {
                        const next = Math.max(10, selFontSize - 2);
                        setSelFontSize(next);
                        updateActiveObject((o) => o.set({ fontSize: next }));
                      }}
                      className="px-1.5 text-[11px] hover:bg-black/5 cursor-pointer"
                    >
                      A-
                    </button>
                    <span className="px-1 text-[11px] text-[#545956] tabular-nums">{selFontSize}</span>
                    <button
                      type="button"
                      onClick={() => {
                        const next = Math.min(120, selFontSize + 2);
                        setSelFontSize(next);
                        updateActiveObject((o) => o.set({ fontSize: next }));
                      }}
                      className="px-1.5 text-[11px] hover:bg-black/5 cursor-pointer"
                    >
                      A+
                    </button>
                  </div>
                  <input
                    type="color"
                    value={selColor}
                    title="文字颜色"
                    onChange={(e) => {
                      setSelColor(e.target.value);
                      updateActiveObject((o) => o.set({ fill: e.target.value }));
                    }}
                    className="w-6 h-6 rounded border border-[#1A1D1C]/15 cursor-pointer bg-transparent"
                  />
                </>
              )}

              <div className="hidden md:flex items-center gap-1 px-1 text-[10px] text-[#6E7370]">
                <span>透明</span>
                <input
                  type="range"
                  min={15}
                  max={100}
                  value={selOpacity}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setSelOpacity(v);
                    updateActiveObject((o) => o.set({ opacity: v / 100 }));
                  }}
                  className="w-12 accent-[#135B56] cursor-pointer"
                />
              </div>

              <button
                type="button"
                title="上移一层"
                onClick={() => {
                  const c = fabricRef.current;
                  const o = c?.getActiveObject();
                  if (c && o) {
                    c.bringObjectForward(o);
                    c.requestRenderAll();
                  }
                }}
                className="p-1.5 rounded-md hover:bg-[#F3F2EE] text-[#4C514E] cursor-pointer"
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="下移一层"
                onClick={() => {
                  const c = fabricRef.current;
                  const o = c?.getActiveObject();
                  if (c && o) {
                    c.sendObjectBackwards(o);
                    c.requestRenderAll();
                  }
                }}
                className="p-1.5 rounded-md hover:bg-[#F3F2EE] text-[#4C514E] cursor-pointer"
              >
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="复制元素"
                onClick={() => void handleDuplicateSelected()}
                className="p-1.5 rounded-md hover:bg-[#F3F2EE] text-[#4C514E] cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="删除选中元素 (Delete)"
                onClick={handleDeleteSelected}
                className="p-1.5 rounded-md hover:bg-[#FEF2F2] text-[#B91C1C] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={exportingPsd}
            onClick={() => void handleDownloadLayeredPsd()}
            title="将画布每个独立元素导出为真分层 .PSD（300 DPI），可直接用本地 Photoshop 打开继续精修"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#1A1D1C]/12 bg-white hover:bg-[#FAF8F4] text-[11px] font-medium text-[#1A1D1C] cursor-pointer transition-colors disabled:opacity-50"
          >
            {exportingPsd ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Layers className="w-3.5 h-3.5 text-[#135B56]" />}
            导出分层 PSD
          </button>
          <button
            type="button"
            onClick={handleDownloadPng}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#1A1D1C]/12 bg-white hover:bg-[#FAF8F4] text-[11px] font-medium text-[#1A1D1C] cursor-pointer transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            PNG
          </button>
          <button
            type="button"
            disabled={saving || reviewOnlyMode}
            onClick={() => void handleSaveBack()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#135B56] hover:bg-[#0F4945] text-white text-[11px] font-medium disabled:opacity-45 cursor-pointer transition-colors"
          >
            {saving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : savedSuccess ? (
              <Check className="w-3.5 h-3.5" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            {savedSuccess ? '已回传到项目' : '回传到项目'}
          </button>
        </div>
      </div>

      {/* Main Split: Left Asset & Template Rail + Center Interactive Artboard */}
      <div className="flex-1 min-h-0 flex">
        <div className="w-[236px] shrink-0 bg-white border-r border-[#1A1D1C]/[0.07] flex flex-col">
          <div className="grid grid-cols-4 border-b border-[#1A1D1C]/[0.06] bg-[#FAF9F6] p-1 gap-0.5">
            {(
              [
                { id: 'templates', label: '模板', icon: LayoutTemplate },
                { id: 'images', label: '图库', icon: ImageIcon },
                { id: 'elements', label: '文印', icon: Type },
                { id: 'backdrop', label: '底色', icon: Palette },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              const active = railTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setRailTab(t.id)}
                  className={`flex flex-col items-center justify-center py-1.5 rounded-lg text-[10px] font-medium cursor-pointer transition-colors ${
                    active ? 'bg-white text-[#135B56] shadow-xs' : 'text-[#737875] hover:text-[#1A1D1C]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 mb-0.5" />
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
            {railTab === 'templates' && (
              <>
                <div className="text-[11px] font-semibold text-[#545956]">一键套用文创版式</div>
                {TEMPLATES.map((tpl) => {
                  const isAct = activeTemplate === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      disabled={buildingTemplate}
                      onClick={() => void applyTemplate(tpl.id)}
                      className={`w-full text-left p-2.5 rounded-xl border transition-all cursor-pointer ${
                        isAct
                          ? 'border-[#135B56] bg-[#135B56]/[0.05] shadow-xs'
                          : 'border-[#1A1D1C]/[0.08] hover:border-[#135B56]/40 bg-[#FAF9F6]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#1A1D1C]">{tpl.label}</span>
                        <span className="px-1.5 py-0.5 rounded bg-black/[0.06] text-[10px] font-mono text-[#545956]">
                          {tpl.ratioLabel}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#7A7F7C] mt-1 leading-relaxed">{tpl.desc}</p>
                    </button>
                  );
                })}
                <div className="pt-2 text-[10.5px] text-[#8C918E] leading-relaxed">
                  提示：点选任意图片即可顶部「一键去白底 / 调色」，双击文字改字，右上角可直出真分层 .PSD 交本地 PS 精修。
                </div>
              </>
            )}

            {railTab === 'images' && (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-[#545956]">本项目图稿（点击置入）</span>
                  <button
                    type="button"
                    onClick={() => localUploadRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#FAF8F4] border border-[#1A1D1C]/10 hover:border-[#135B56]/40 text-[10px] font-medium text-[#135B56] cursor-pointer"
                  >
                    <Upload className="w-3 h-3" />
                    本地上传
                  </button>
                  <input
                    ref={localUploadRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleLocalUpload}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {projectImages.map((img) => (
                    <button
                      key={img.id}
                      type="button"
                      onClick={() => void addImageToCanvas(img.url, img.label)}
                      className="group text-left rounded-xl overflow-hidden border border-[#1A1D1C]/[0.08] hover:border-[#135B56] bg-[#FAF9F6] transition-all cursor-pointer"
                    >
                      <div className="aspect-square w-full bg-[#ECEAE4] overflow-hidden">
                        <img
                          src={img.url}
                          alt={img.label}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                        />
                      </div>
                      <div className="px-1.5 py-1">
                        <div className="text-[10px] font-medium text-[#1A1D1C] truncate">{img.label}</div>
                        <div className="text-[9px] text-[#868B87]">{img.tag}</div>
                      </div>
                    </button>
                  ))}
                </div>
              </>
            )}

            {railTab === 'elements' && (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-[#545956]">文字组件</div>
                  <button
                    type="button"
                    onClick={() => addTextNode('heading')}
                    className="w-full px-3 py-2 rounded-xl border border-[#1A1D1C]/10 hover:border-[#135B56] bg-[#FAF9F6] text-left cursor-pointer"
                  >
                    <div className="text-sm font-bold text-[#1A1D1C]" style={{ fontFamily: FONT_PRESETS[0].value }}>
                      添加国风主标题
                    </div>
                    <div className="text-[10px] text-[#868B87]">宋体衬线 · 双击改字</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => addTextNode('subtitle')}
                    className="w-full px-3 py-2 rounded-xl border border-[#1A1D1C]/10 hover:border-[#135B56] bg-[#FAF9F6] text-left cursor-pointer"
                  >
                    <div className="text-xs font-semibold text-[#3C403E]">添加馆藏副标题</div>
                    <div className="text-[10px] text-[#868B87]">自动带入馆别与朝代</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => addTextNode('spec')}
                    className="w-full px-3 py-2 rounded-xl border border-[#1A1D1C]/10 hover:border-[#135B56] bg-[#FAF9F6] text-left cursor-pointer"
                  >
                    <div className="text-xs text-[#545956]">添加工艺材质参数</div>
                    <div className="text-[10px] text-[#868B87]">自动带入当前项目材质</div>
                  </button>
                </div>

                <div className="pt-2 border-t border-[#1A1D1C]/[0.06] space-y-2">
                  <div className="text-[11px] font-semibold text-[#545956]">朱红馆藏印章</div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      maxLength={4}
                      value={sealText}
                      onChange={(e) => setSealText(e.target.value)}
                      placeholder="4字印文"
                      className="flex-1 h-8 px-2.5 rounded-lg border border-[#1A1D1C]/12 bg-[#FAF9F6] text-xs text-[#1A1D1C] outline-none focus:border-[#135B56]"
                    />
                    <button
                      type="button"
                      onClick={addSealNode}
                      className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-[#9E2A22] hover:bg-[#82211A] text-white text-[11px] font-medium cursor-pointer shrink-0"
                    >
                      <Stamp className="w-3.5 h-3.5" />
                      盖章
                    </button>
                  </div>
                </div>

                <div className="pt-2 border-t border-[#1A1D1C]/[0.06] space-y-1.5">
                  <div className="text-[11px] font-semibold text-[#545956]">装饰与色标</div>
                  <button
                    type="button"
                    onClick={addPaletteStripNode}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-xl border border-[#1A1D1C]/10 hover:border-[#135B56] bg-[#FAF9F6] text-xs text-[#1A1D1C] cursor-pointer"
                  >
                    <span>插入项目色卡条</span>
                    <span className="flex items-center gap-0.5">
                      {paletteColors.slice(0, 4).map((hex) => (
                        <span key={hex} className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: hex }} />
                      ))}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={addGoldBorderNode}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-xl border border-[#1A1D1C]/10 hover:border-[#135B56] bg-[#FAF9F6] text-xs text-[#1A1D1C] cursor-pointer"
                  >
                    <span>插入烫金线框</span>
                    <Sparkles className="w-3.5 h-3.5 text-[#C8A35F]" />
                  </button>
                </div>
              </div>
            )}

            {railTab === 'backdrop' && (
              <div className="space-y-3">
                <div className="text-[11px] font-semibold text-[#545956]">画布底色预设</div>
                <div className="grid grid-cols-2 gap-2">
                  {BG_PRESETS.map((bg) => (
                    <button
                      key={bg.name}
                      type="button"
                      onClick={() => handleChangeBg(bg.color)}
                      className={`flex items-center gap-2 p-2 rounded-xl border text-left cursor-pointer transition-all ${
                        canvasBg === bg.color
                          ? 'border-[#135B56] bg-[#135B56]/[0.05]'
                          : 'border-[#1A1D1C]/10 hover:border-[#135B56]/40 bg-[#FAF9F6]'
                      }`}
                    >
                      <span
                        className="w-5 h-5 rounded-md border border-black/15 shrink-0"
                        style={{ backgroundColor: bg.color }}
                      />
                      <span className="text-[11px] font-medium text-[#1A1D1C] truncate">{bg.name}</span>
                    </button>
                  ))}
                </div>
                <div className="pt-2 border-t border-[#1A1D1C]/[0.06] space-y-1.5">
                  <div className="text-[11px] font-semibold text-[#545956]">项目特征色快捷填充</div>
                  <div className="flex flex-wrap gap-1.5">
                    {paletteColors.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        title={`设为底色 ${hex}`}
                        onClick={() => handleChangeBg(hex)}
                        className="w-7 h-7 rounded-lg border border-black/15 cursor-pointer hover:scale-105 transition-transform"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Center Interactive Fabric Stage */}
        <div
          ref={stageWrapRef}
          className="flex-1 min-w-0 h-full overflow-hidden flex items-center justify-center relative bg-[#ECEAE4]"
          style={{
            backgroundImage: 'radial-gradient(rgba(26,29,28,0.08) 1px, transparent 1px)',
            backgroundSize: '18px 18px',
          }}
        >
          {buildingTemplate && (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-white/60 backdrop-blur-[1px]">
              <span className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white shadow-md border border-black/10 text-xs font-medium text-[#1A1D1C]">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#135B56]" />
                正在套用版式并载入当前项目图稿...
              </span>
            </div>
          )}

          <div
            style={{
              width: currentSpec.width * scaleZoom,
              height: currentSpec.height * scaleZoom,
            }}
            className="relative shadow-[0_18px_48px_rgba(26,29,28,0.16)] ring-1 ring-black/10 bg-white overflow-hidden"
          >
            <div
              style={{
                width: currentSpec.width,
                height: currentSpec.height,
                transform: `scale(${scaleZoom})`,
                transformOrigin: 'top left',
              }}
            >
              <canvas ref={canvasElRef} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
