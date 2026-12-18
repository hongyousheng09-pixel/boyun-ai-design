import React, { useEffect, useRef, useState } from 'react';
import { Sparkles, Download, Loader2, RefreshCw } from 'lucide-react';
import type { DesignTask } from '../../types';
import { api } from '../../api';

interface ArtTypographyPanelProps {
  task: DesignTask;
  onSaveAsConcept: (dataUrl: string, title: string, prompt: string) => void;
  onNotify: (msg: string) => void;
}

interface FontPreset {
  id: string;
  label: string;
  fontFamily: string;
  weight: string;
  italic?: boolean;
  scaleX?: number;
  scaleY?: number;
  dynamicSize?: boolean;
  carvedOutline?: boolean;
}

const FONT_STYLES: FontPreset[] = [
  {
    id: 'song-editorial',
    label: '宋韵书刻',
    fontFamily: '"Noto Serif SC", "Songti SC", "STSong", "SimSun", serif',
    weight: '700',
  },
  {
    id: 'shoujin',
    label: '瘦金风骨',
    fontFamily: '"FangSong", "STFangsong", "Noto Serif SC", serif',
    weight: '600',
    scaleX: 0.82,
    scaleY: 1.18,
  },
  {
    id: 'calligraphy',
    label: '典雅行楷',
    fontFamily: '"KaiTi", "STKaiti", "BiauKai", "Noto Serif SC", serif',
    weight: '600',
    italic: true,
  },
  {
    id: 'cursive',
    label: '豪放行草',
    fontFamily: '"KaiTi", "STKaiti", "STXingkai", serif',
    weight: '700',
    italic: true,
    dynamicSize: true,
  },
  {
    id: 'seal',
    label: '古雅篆刻',
    fontFamily: '"FangSong", "STFangsong", "SimSun", serif',
    weight: '700',
    scaleX: 0.88,
    scaleY: 1.12,
    carvedOutline: true,
  },
  {
    id: 'lishu',
    label: '敦厚汉隶',
    fontFamily: '"LiSu", "STLiti", "Songti SC", "SimSun", serif',
    weight: '700',
    scaleX: 1.16,
    scaleY: 0.88,
  },
  {
    id: 'weibei',
    label: '魏碑摩崖',
    fontFamily: '"SimHei", "STZhongsong", "Songti SC", serif',
    weight: '800',
    carvedOutline: true,
  },
  {
    id: 'modern-guofeng',
    label: '现代国潮黑',
    fontFamily: '"PingFang SC", "Microsoft YaHei", sans-serif',
    weight: '800',
  },
];

interface FinishPreset {
  id: string;
  label: string;
  stops: [string, string, string];
  strokeColor?: string;
  strokeWidthRatio?: number;
  darkPreview?: boolean;
  glowColor?: string;
}

const FINISH_STYLES: FinishPreset[] = [
  { id: 'gold', label: '哑光烫金', stops: ['#F6E4B4', '#C99E4E', '#8F6824'], darkPreview: true },
  { id: 'celadon', label: '青瓷玉釉', stops: ['#A6DCD3', '#499389', '#0F5F5B'] },
  { id: 'cinnabar', label: '宫墙朱砂', stops: ['#E37160', '#B5382B', '#7C1F17'] },
  { id: 'ink', label: '浓淡水墨', stops: ['#525B68', '#1F242D', '#0A0C0F'] },
  { id: 'silver', label: '古法鎏银', stops: ['#F3F6FA', '#B4BECB', '#646E7D'], darkPreview: true },
  { id: 'qinglv', label: '石青青绿', stops: ['#569C8E', '#2D6C8A', '#1B3F66'] },
  {
    id: 'enamel-gold',
    label: '珐琅描金',
    stops: ['#73B8AD', '#286E67', '#0F4541'],
    strokeColor: '#DFB968',
    strokeWidthRatio: 0.032,
  },
  {
    id: 'jade',
    label: '和田白玉',
    stops: ['#FFFFFF', '#E3ECE7', '#B6C9C0'],
    darkPreview: true,
    glowColor: 'rgba(218, 240, 232, 0.45)',
  },
  {
    id: 'wood',
    label: '竹木阴刻',
    stops: ['#A88253', '#6E4F2E', '#432D17'],
    strokeColor: '#E5CFA8',
    strokeWidthRatio: 0.018,
  },
];

type LayoutMode = 'horizontal' | 'vertical' | 'stagger' | 'plaque';
type DecorMode = 'none' | 'brush' | 'moon' | 'frame' | 'goldfoil';

export const ArtTypographyPanel: React.FC<ArtTypographyPanelProps> = ({
  task,
  onSaveAsConcept,
  onNotify,
}) => {
  const defaultTitle = task.title.includes('青瓷')
    ? '龙泉清韵'
    : task.title.includes('香囊')
      ? '盛唐芳华'
      : task.title.includes('山水')
        ? '青绿山河'
        : task.title.split('·')[0].trim().slice(0, 6) || '博韵文创';

  const [mainText, setMainText] = useState(defaultTitle);
  const [subText, setSubText] = useState(`${task.dynasty} · ${task.museum}`);
  const [fontId, setFontId] = useState(FONT_STYLES[0].id);
  const [finishId, setFinishId] = useState(FINISH_STYLES[0].id);
  const [useCustomColor, setUseCustomColor] = useState(false);
  const [customColor, setCustomColor] = useState('#0F5F5B');
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('horizontal');
  const [decorMode, setDecorMode] = useState<DecorMode>('brush');
  const [letterSpacing, setLetterSpacing] = useState(18);
  const [emboss3D, setEmboss3D] = useState(true);
  const [showSeal, setShowSeal] = useState(true);
  const [sealShape, setSealShape] = useState<'square' | 'round'>('square');
  const [sealText, setSealText] = useState('博韵');
  const [customStylePrompt, setCustomStylePrompt] = useState('');
  const [seedOffset, setSeedOffset] = useState(0);
  const [generating, setGenerating] = useState(false);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const fontStyle = FONT_STYLES.find((f) => f.id === fontId) ?? FONT_STYLES[0];
  const finishStyle = FINISH_STYLES.find((f) => f.id === finishId) ?? FINISH_STYLES[0];

  const getActiveStops = (): [string, string, string] => {
    if (useCustomColor) {
      return [customColor, customColor, '#1F242D'];
    }
    return finishStyle.stops;
  };

  const drawTypography = (canvas: HTMLCanvasElement, size: number, transparentBg: boolean) => {
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, size, size);
    const stops = getActiveStops();

    if (!transparentBg) {
      const bg = ctx.createLinearGradient(0, 0, size, size);
      if (!useCustomColor && finishStyle.darkPreview) {
        bg.addColorStop(0, '#1C2423');
        bg.addColorStop(1, '#0F1413');
      } else {
        bg.addColorStop(0, '#FAF8F3');
        bg.addColorStop(1, '#EFECE4');
      }
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, size, size);
    }

    const chars = (mainText.trim() || '博韵文创').split('');
    const n = chars.length;

    // 1. Background Decor Element
    ctx.save();
    if (decorMode === 'brush') {
      ctx.globalAlpha = 0.14;
      ctx.fillStyle = stops[1];
      ctx.beginPath();
      ctx.ellipse(
        size * 0.5,
        size * 0.48,
        size * (layoutMode === 'vertical' ? 0.15 : 0.39),
        size * (layoutMode === 'vertical' ? 0.37 : 0.13),
        ((seedOffset % 3) - 1) * 0.07,
        0,
        Math.PI * 2
      );
      ctx.fill();
    } else if (decorMode === 'moon') {
      const mGrad = ctx.createRadialGradient(
        size * 0.5,
        size * 0.47,
        size * 0.04,
        size * 0.5,
        size * 0.47,
        size * 0.34
      );
      mGrad.addColorStop(0, `${stops[0]}38`);
      mGrad.addColorStop(0.75, `${stops[1]}18`);
      mGrad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = mGrad;
      ctx.beginPath();
      ctx.arc(size * 0.5, size * 0.47, size * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = `${stops[1]}44`;
      ctx.lineWidth = size * 0.003;
      ctx.stroke();
    } else if (decorMode === 'frame' || layoutMode === 'plaque') {
      const padX = layoutMode === 'vertical' ? size * 0.27 : size * 0.1;
      const padY = layoutMode === 'vertical' ? size * 0.1 : size * 0.27;
      ctx.strokeStyle = stops[1];
      ctx.lineWidth = size * 0.005;
      ctx.strokeRect(padX, padY, size - padX * 2, size - padY * 2);
      ctx.lineWidth = size * 0.002;
      ctx.strokeRect(
        padX + size * 0.014,
        padY + size * 0.014,
        size - (padX + size * 0.014) * 2,
        size - (padY + size * 0.014) * 2
      );
    } else if (decorMode === 'goldfoil') {
      for (let i = 0; i < 42; i++) {
        const px = ((Math.sin(i * 19.3 + seedOffset) * 0.5 + 0.5) * 0.78 + 0.11) * size;
        const py = ((Math.cos(i * 31.7 + seedOffset) * 0.5 + 0.5) * 0.64 + 0.18) * size;
        const rad = (0.003 + (i % 4) * 0.0022) * size;
        ctx.fillStyle = i % 2 === 0 ? '#E8CA7E' : stops[0];
        ctx.globalAlpha = 0.22 + (i % 3) * 0.14;
        ctx.beginPath();
        ctx.arc(px, py, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // 2. Gradient Fill
    const grad = ctx.createLinearGradient(size * 0.18, size * 0.18, size * 0.82, size * 0.82);
    grad.addColorStop(0, stops[0]);
    grad.addColorStop(0.5, stops[1]);
    grad.addColorStop(1, stops[2]);

    const spacingFactor = 1 + letterSpacing / 100;
    const baseFontSize =
      layoutMode === 'vertical'
        ? Math.min(size * 0.15, (size * 0.64) / Math.max(n, 2))
        : Math.min(size * 0.185, (size * 0.72) / Math.max(n, 2));

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const drawChar = (ch: string, x: number, y: number, fSize: number, rot: number) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.scale(fontStyle.scaleX ?? 1, fontStyle.scaleY ?? 1);
      ctx.font = `${fontStyle.italic ? 'italic ' : ''}${fontStyle.weight} ${fSize}px ${fontStyle.fontFamily}`;

      if (emboss3D) {
        ctx.shadowColor = finishStyle.glowColor
          ? finishStyle.glowColor
          : !useCustomColor && finishStyle.darkPreview
            ? 'rgba(0,0,0,0.58)'
            : 'rgba(16,24,40,0.18)';
        ctx.shadowBlur = size * 0.016;
        ctx.shadowOffsetX = size * 0.005;
        ctx.shadowOffsetY = size * 0.009;
      }

      if (finishStyle.strokeColor || fontStyle.carvedOutline) {
        ctx.strokeStyle = finishStyle.strokeColor || stops[2];
        ctx.lineWidth = fSize * (finishStyle.strokeWidthRatio ?? 0.025);
        ctx.lineJoin = 'round';
        ctx.strokeText(ch, 0, 0);
      }

      ctx.fillStyle = grad;
      ctx.fillText(ch, 0, 0);
      ctx.restore();
    };

    if (layoutMode === 'vertical') {
      const step = baseFontSize * (0.98 + letterSpacing / 140);
      const startY = size * 0.48 - ((n - 1) * step) / 2;
      chars.forEach((ch, idx) => {
        const jx = Math.sin(idx * 1.6 + seedOffset) * (size * 0.008);
        const fSz = fontStyle.dynamicSize ? baseFontSize * (idx === 0 ? 1.18 : 0.94 + (idx % 2) * 0.1) : baseFontSize;
        drawChar(ch, size * 0.52 + jx, startY + idx * step, fSz, Math.cos(idx + seedOffset) * 0.02);
      });
    } else if (layoutMode === 'stagger') {
      // First character emphasized + diagonal editorial rhythm
      const step = baseFontSize * (0.92 + letterSpacing / 130);
      const startX = size * 0.5 - ((n - 1) * step) / 2;
      chars.forEach((ch, idx) => {
        const fSz = idx === 0 ? baseFontSize * 1.32 : baseFontSize * (idx % 2 === 1 ? 0.88 : 1.04);
        const dy = idx === 0 ? -size * 0.03 : (idx % 2 === 1 ? size * 0.045 : -size * 0.02);
        const rot = idx === 0 ? -0.04 : ((idx % 2 === 0 ? 1 : -1) * 0.03);
        drawChar(ch, startX + idx * step, size * 0.47 + dy, fSz, rot);
      });
    } else {
      const step = baseFontSize * spacingFactor;
      const startX = size * 0.5 - ((n - 1) * step) / 2;
      chars.forEach((ch, idx) => {
        const jy = Math.sin(idx * 1.7 + seedOffset) * (size * 0.008);
        const rot = Math.cos(idx * 2.1 + seedOffset) * (fontStyle.dynamicSize ? 0.055 : 0.02);
        const fSz = fontStyle.dynamicSize ? baseFontSize * (idx === 0 ? 1.16 : 0.94 + (idx % 2) * 0.09) : baseFontSize;
        drawChar(ch, startX + idx * step, size * 0.47 + jy, fSz, rot);
      });
    }
    ctx.restore();

    // 3. Subtitle
    if (subText.trim()) {
      ctx.save();
      ctx.font = `500 ${size * 0.025}px ${fontStyle.fontFamily}`;
      ctx.fillStyle =
        !useCustomColor && finishStyle.darkPreview && !transparentBg
          ? 'rgba(244,223,170,0.78)'
          : '#666D7A';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (layoutMode === 'vertical') {
        const subChars = subText.trim().slice(0, 14).split('');
        subChars.forEach((c, i) => {
          ctx.fillText(c, size * 0.34, size * 0.24 + i * (size * 0.035));
        });
      } else {
        ctx.fillText(subText.trim(), size * 0.5, size * 0.66);
      }
      ctx.restore();
    }

    // 4. Traditional Cinnabar Seal Stamp (Square or Round)
    if (showSeal && sealText.trim()) {
      const sealSize = size * 0.082;
      const sx = layoutMode === 'vertical' ? size * 0.34 - sealSize / 2 : size * 0.78;
      const sy = layoutMode === 'vertical' ? size * 0.76 : size * 0.6;
      ctx.save();
      ctx.fillStyle = '#B8342A';
      ctx.beginPath();
      if (sealShape === 'round') {
        ctx.arc(sx + sealSize / 2, sy + sealSize / 2, sealSize / 2, 0, Math.PI * 2);
      } else {
        ctx.roundRect(sx, sy, sealSize, sealSize, sealSize * 0.14);
      }
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = size * 0.003;
      if (sealShape === 'round') {
        ctx.beginPath();
        ctx.arc(sx + sealSize / 2, sy + sealSize / 2, sealSize * 0.42, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.strokeRect(sx + sealSize * 0.1, sy + sealSize * 0.1, sealSize * 0.8, sealSize * 0.8);
      }
      ctx.fillStyle = '#FFFDF9';
      ctx.font = `700 ${sealSize * 0.36}px "Songti SC", "SimSun", serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const sChars = sealText.trim().slice(0, 2);
      if (sChars.length === 2) {
        ctx.fillText(sChars[0], sx + sealSize * 0.5, sy + sealSize * 0.33);
        ctx.fillText(sChars[1], sx + sealSize * 0.5, sy + sealSize * 0.69);
      } else {
        ctx.fillText(sChars[0], sx + sealSize * 0.5, sy + sealSize * 0.52);
      }
      ctx.restore();
    }
  };

  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    drawTypography(canvas, 1024, true);
  }, [
    mainText,
    subText,
    fontId,
    finishId,
    useCustomColor,
    customColor,
    layoutMode,
    decorMode,
    letterSpacing,
    emboss3D,
    showSeal,
    sealShape,
    sealText,
    seedOffset,
  ]);

  const handleGenerateVariant = () => {
    setGenerating(true);
    setTimeout(() => {
      setSeedOffset((v) => v + 1);
      setGenerating(false);
      onNotify(
        `即梦已生成「${mainText}」新变体（${fontStyle.label} · ${
          useCustomColor ? '自定义专色' : finishStyle.label
        }${customStylePrompt.trim() ? ` · ${customStylePrompt.trim()}` : ''}）`
      );
    }, 520);
  };

  const handleExportTransparentPng = () => {
    const canvas = document.createElement('canvas');
    drawTypography(canvas, 3000, true);
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `${task.code}_国风艺术字_${mainText}_透明3K.png`;
    a.click();
    onNotify('已导出 3000px 透明底国风艺术字 PNG（可直接拖入 PS / Ai）');
  };

  const handleExportSvg = () => {
    const cleanMain = mainText.trim() || '博韵文创';
    const stops = getActiveStops();
    const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 1200" width="1200" height="1200">
  <defs>
    <linearGradient id="artGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${stops[0]}" />
      <stop offset="50%" stop-color="${stops[1]}" />
      <stop offset="100%" stop-color="${stops[2]}" />
    </linearGradient>
  </defs>
  <text x="600" y="560" text-anchor="middle" fill="url(#artGrad)" font-size="168" font-weight="700" font-family="Songti SC, SimSun, serif" ${
    layoutMode === 'vertical' ? 'writing-mode="tb"' : ''
  }>${cleanMain}</text>
  ${
    subText.trim()
      ? `<text x="600" y="760" text-anchor="middle" fill="#666D7A" font-size="32" font-family="Songti SC, SimSun, serif">${subText.trim()}</text>`
      : ''
  }
  ${
    showSeal && sealText.trim()
      ? `<g transform="translate(910, 710)">${
          sealShape === 'round'
            ? '<circle cx="46" cy="46" r="46" fill="#B8342A" />'
            : '<rect width="92" height="92" rx="12" fill="#B8342A" />'
        }<text x="46" y="58" text-anchor="middle" fill="#FFFFFF" font-size="34" font-weight="700" font-family="Songti SC, serif">${sealText.trim().slice(0, 2)}</text></g>`
      : ''
  }
</svg>`;
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${task.code}_国风艺术字_${cleanMain}.svg`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onNotify('已导出矢量艺术字 SVG（可直接用 Illustrator 转曲微调）');
  };

  const [aiGenerating, setAiGenerating] = useState(false);

  const handleAiGenerateTypography = async () => {
    const cleanMain = mainText.trim() || '博韵文创';
    setAiGenerating(true);
    try {
      const prompt = `高级中国博物馆文创书法艺术字设计，主文字必须准确无误地书写中文「${cleanMain}」，字体风格：${fontStyle.label}，质感：${useCustomColor ? customColor : finishStyle.label}，纯白 #FFFFFF 干净无杂色背景，居中构图，笔锋苍劲优雅，适合直接抠图烫金印制于文创礼盒，不要添加多余小字`;
      const res = await api.aiGenerate({
        taskId: task.id,
        modelId: 'jimeng',
        prompt,
        aspectRatio: '16:9',
        styleTag: '国风艺术字',
      });
      if (res.variant?.image) {
        onSaveAsConcept(res.variant.image, `AI艺术字 · ${cleanMain}`, prompt);
        onNotify(`已由 AI 生成「${cleanMain}」国风艺术字并放入画布！`);
      } else {
        throw new Error(res.errorMessage || '模型未返回艺术字图片');
      }
    } catch (err) {
      onNotify(err instanceof Error ? `AI 艺术字生成失败：${err.message}` : 'AI 艺术字生成失败');
    } finally {
      setAiGenerating(false);
    }
  };

  const handleSaveToConcepts = () => {
    const canvas = document.createElement('canvas');
    drawTypography(canvas, 1536, false);
    const dataUrl = canvas.toDataURL('image/png');
    onSaveAsConcept(
      dataUrl,
      `艺术字 · ${mainText}`,
      `即梦国风艺术字「${mainText}」，${fontStyle.label}，${
        useCustomColor ? `专色${customColor}` : finishStyle.label
      }${customStylePrompt.trim() ? `，${customStylePrompt.trim()}` : ''}`
    );
  };

  return (
    <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
      {/* Left Controls */}
      <div className="w-full lg:w-[368px] shrink-0 bg-white border-r border-black/[0.07] p-5 overflow-y-auto space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-[#111318]">国风艺术字生成</h2>
            <p className="text-[11px] text-[#868C98] mt-0.5">8 种书体 · 9 种工艺质感 · 支持自定义专色</p>
          </div>
          <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-[#F3EEFB] text-[#6E49B8]">
            即梦艺术字
          </span>
        </div>

        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-medium text-[#525866] mb-1">主题文案</label>
              <input
                type="text"
                maxLength={10}
                value={mainText}
                onChange={(e) => setMainText(e.target.value)}
                placeholder="例：龙泉清韵"
                className="w-full px-3 py-2 rounded-xl border border-black/[0.1] text-sm font-serif-cn focus:outline-none focus:border-[#0F5F5B]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#525866] mb-1">副标题 / 落款</label>
              <input
                type="text"
                value={subText}
                onChange={(e) => setSubText(e.target.value)}
                placeholder="馆藏落款"
                className="w-full px-2.5 py-2 rounded-xl border border-black/[0.1] text-xs focus:outline-none focus:border-[#0F5F5B]"
              />
            </div>
          </div>

          {/* 8 Font Styles */}
          <div>
            <label className="block text-xs font-medium text-[#525866] mb-1.5">
              书体风格（8 种）
            </label>
            <div className="grid grid-cols-4 gap-1.5">
              {FONT_STYLES.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFontId(f.id)}
                  className={`py-1.5 px-1 rounded-xl border text-[11px] font-medium cursor-pointer transition-all truncate ${
                    fontId === f.id
                      ? 'border-[#0F5F5B] bg-[#EBF5F4] text-[#0F5F5B]'
                      : 'border-black/[0.08] text-[#525866] hover:border-black/20'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* 9 Finishes + Custom Pantone Color */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-[#525866]">工艺质感（9 种 + 专色）</label>
              <label className="inline-flex items-center gap-1 text-[11px] text-[#0F5F5B] cursor-pointer">
                <input
                  type="color"
                  value={customColor}
                  onChange={(e) => {
                    setCustomColor(e.target.value);
                    setUseCustomColor(true);
                  }}
                  className="w-4 h-4 rounded border-0 cursor-pointer"
                />
                <span>自定义专色</span>
              </label>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {FINISH_STYLES.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => {
                    setFinishId(st.id);
                    setUseCustomColor(false);
                  }}
                  className={`py-1.5 px-2 rounded-xl border text-[11px] font-medium cursor-pointer transition-all flex items-center gap-1.5 ${
                    !useCustomColor && finishId === st.id
                      ? 'border-[#111318] bg-[#111318] text-white'
                      : 'border-black/[0.08] text-[#525866] hover:border-black/20'
                  }`}
                >
                  <span
                    className="w-3 h-3 rounded-full shrink-0 border border-white/40"
                    style={{
                      background: `linear-gradient(135deg, ${st.stops[0]}, ${st.stops[2]})`,
                    }}
                  />
                  <span className="truncate">{st.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* 4 Layout Modes */}
          <div>
            <label className="block text-xs font-medium text-[#525866] mb-1.5">构图版式</label>
            <div className="grid grid-cols-4 gap-1 bg-[#F2F3F6] p-0.5 rounded-xl">
              {(
                [
                  { id: 'horizontal', label: '居中横排' },
                  { id: 'vertical', label: '古籍竖排' },
                  { id: 'stagger', label: '错落大小' },
                  { id: 'plaque', label: '牌匾框线' },
                ] as { id: LayoutMode; label: string }[]
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setLayoutMode(m.id)}
                  className={`py-1.5 rounded-lg text-[11px] font-medium cursor-pointer ${
                    layoutMode === m.id ? 'bg-white text-[#111318] shadow-2xs' : 'text-[#666D7A]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {/* 5 Background Decor Motifs */}
          <div>
            <label className="block text-xs font-medium text-[#525866] mb-1.5">背景纹样底衬</label>
            <div className="grid grid-cols-5 gap-1">
              {(
                [
                  { id: 'none', label: '纯字' },
                  { id: 'brush', label: '墨韵' },
                  { id: 'moon', label: '圆月' },
                  { id: 'frame', label: '回纹框' },
                  { id: 'goldfoil', label: '撒金箔' },
                ] as { id: DecorMode; label: string }[]
              ).map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setDecorMode(d.id)}
                  className={`py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer ${
                    decorMode === d.id
                      ? 'border-[#0F5F5B] bg-[#EBF5F4] text-[#0F5F5B]'
                      : 'border-black/[0.08] text-[#525866]'
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>

          {/* Letter spacing + 3D emboss + Seal */}
          <div className="grid grid-cols-2 gap-3 pt-1">
            <div>
              <div className="flex justify-between text-[11px] text-[#525866] mb-1">
                <span>字距</span>
                <span className="font-mono text-[#0F5F5B]">{letterSpacing}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={45}
                value={letterSpacing}
                onChange={(e) => setLetterSpacing(Number(e.target.value))}
                className="w-full accent-[#0F5F5B]"
              />
            </div>

            <div className="flex items-end pb-1">
              <label className="flex items-center gap-1.5 text-xs text-[#525866] cursor-pointer">
                <input
                  type="checkbox"
                  checked={emboss3D}
                  onChange={(e) => setEmboss3D(e.target.checked)}
                  className="accent-[#0F5F5B]"
                />
                <span>立体浮雕投影</span>
              </label>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs text-[#525866] cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={showSeal}
                onChange={(e) => setShowSeal(e.target.checked)}
                className="accent-[#B8342A]"
              />
              <span>朱砂印章</span>
            </label>
            <input
              type="text"
              maxLength={2}
              disabled={!showSeal}
              value={sealText}
              onChange={(e) => setSealText(e.target.value)}
              className="w-16 px-2 py-1 rounded-lg border border-black/[0.1] text-xs text-center disabled:opacity-45"
            />
            <div className="inline-flex bg-[#F2F3F6] p-0.5 rounded-lg">
              <button
                type="button"
                disabled={!showSeal}
                onClick={() => setSealShape('square')}
                className={`px-2 py-1 rounded text-[10px] cursor-pointer ${
                  sealShape === 'square' ? 'bg-white text-[#111318] font-medium' : 'text-[#666D7A]'
                }`}
              >
                方印
              </button>
              <button
                type="button"
                disabled={!showSeal}
                onClick={() => setSealShape('round')}
                className={`px-2 py-1 rounded text-[10px] cursor-pointer ${
                  sealShape === 'round' ? 'bg-white text-[#111318] font-medium' : 'text-[#666D7A]'
                }`}
              >
                圆印
              </button>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[#868C98] mb-1">
              补充风格描述（可选，自定义任意字体质感）
            </label>
            <input
              type="text"
              value={customStylePrompt}
              onChange={(e) => setCustomStylePrompt(e.target.value)}
              placeholder="例：冰裂纹开片金粉、敦煌飞天飘带笔锋..."
              className="w-full px-3 py-1.5 rounded-xl border border-black/[0.08] bg-[#FAFBFD] text-xs focus:outline-none focus:border-[#0F5F5B] focus:bg-white"
            />
          </div>
        </div>

        <div className="space-y-2 pt-2 border-t border-black/[0.06]">
          <div className="flex gap-1.5">
            {seedOffset > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSeedOffset((v) => Math.max(0, v - 1));
                  onNotify(`已回退至上一版字形布局（第 ${seedOffset} 版）`);
                }}
                className="px-3 py-2.5 rounded-xl border border-[#1C1917]/[0.12] bg-white hover:bg-[#FAF8F4] text-xs font-medium text-[#5C5954] hover:text-[#135B56] cursor-pointer shrink-0 transition-colors"
              >
                上一版
              </button>
            )}
            <button
              type="button"
              disabled={generating}
              onClick={handleGenerateVariant}
              className="flex-1 py-2.5 rounded-xl bg-[#6E49B8] hover:bg-[#5B3B9B] text-white text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              即梦换一版字形布局{seedOffset > 0 ? ` (#${seedOffset + 1})` : ''}
            </button>
          </div>
          <button
            type="button"
            disabled={aiGenerating}
            onClick={() => void handleAiGenerateTypography()}
            className="w-full py-2 rounded-xl bg-[#E9F3F1] hover:bg-[#D4EAE6] text-[#135B56] border border-[#135B56]/20 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-55"
          >
            {aiGenerating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            {aiGenerating ? '正在调用 AI 生成书法艺术字...' : 'AI 真实生成书法艺术字（云端引擎）'}
          </button>
          <button
            type="button"
            onClick={handleSaveToConcepts}
            className="w-full py-2 rounded-xl bg-[#0F5F5B] hover:bg-[#0B4A47] text-white text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            存入当前项目概念库
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleExportTransparentPng}
              className="py-2 rounded-xl border border-black/[0.1] bg-white hover:bg-[#F5F6F8] text-[11px] font-medium text-[#111318] flex items-center justify-center gap-1 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#0F5F5B]" />
              3K 透明 PNG
            </button>
            <button
              type="button"
              onClick={handleExportSvg}
              className="py-2 rounded-xl border border-black/[0.1] bg-white hover:bg-[#F5F6F8] text-[11px] font-medium text-[#111318] flex items-center justify-center gap-1 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#D97706]" />
              矢量 SVG (Ai)
            </button>
          </div>
        </div>
      </div>

      {/* Right: Transparent Checkerboard Live Preview */}
      <div className="flex-1 bg-studio-grid p-6 lg:p-10 flex flex-col items-center justify-center overflow-y-auto">
        <div className="w-full max-w-[min(74vh,820px)] space-y-3">
          <div className="flex items-center justify-between text-xs text-[#525866]">
            <span className="font-medium text-[#111318]">
              {fontStyle.label} · {useCustomColor ? `自定义专色 ${customColor}` : finishStyle.label}
            </span>
            <span className="text-[11px] text-[#868C98] font-mono">3000 × 3000 PNG / SVG</span>
          </div>
          <div className="aspect-square w-full rounded-2xl overflow-hidden border border-black/[0.08] shadow-[0_18px_50px_rgba(16,24,40,0.1)] bg-checkerboard flex items-center justify-center">
            <canvas ref={previewCanvasRef} className="w-full h-full object-contain" />
          </div>
        </div>
      </div>
    </div>
  );
};
