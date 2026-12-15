import React, { useState } from 'react';
import {
  Upload,
  Sun,
  Sparkles,
  Download,
  Eye,
  Trash2,
  Plus,
  Loader2,
  SlidersHorizontal,
  RotateCcw,
} from 'lucide-react';
import type { DesignTask } from '../../types';

interface MultiImageLightingPanelProps {
  task: DesignTask;
  defaultSubjectImage: string;
  onSaveAsConcept: (dataUrl: string, title: string, prompt: string) => void;
  onOpenLightbox: (src: string, title: string) => void;
  onNotify: (msg: string) => void;
}

const SCENE_PRESETS = [
  {
    id: 'warm-linen',
    name: '暖米宣纸棚拍',
    bg: 'radial-gradient(circle at 35% 30%, #FBF8F1 0%, #ECE5D8 65%, #D9CFC0 100%)',
    tint: 'rgba(255, 240, 210, 0.22)',
  },
  {
    id: 'museum-dark',
    name: '博物馆展柜暗调',
    bg: 'radial-gradient(circle at 50% 25%, #2D3332 0%, #171B1A 65%, #0D1010 100%)',
    tint: 'rgba(220, 195, 140, 0.26)',
  },
  {
    id: 'celadon-mist',
    name: '青瓷素雅柔光',
    bg: 'radial-gradient(circle at 40% 35%, #F2F7F6 0%, #DCEAE7 68%, #C4DAD5 100%)',
    tint: 'rgba(200, 238, 232, 0.24)',
  },
  {
    id: 'stone-table',
    name: '洞石自然窗光',
    bg: 'linear-gradient(135deg, #E8E3D9 0%, #D6CEC1 55%, #BFB6A6 100%)',
    tint: 'rgba(255, 244, 224, 0.24)',
  },
];

const MATERIAL_PRESETS = [
  { id: 'glaze', name: '粉青玉质釉光', filter: 'contrast(1.06) saturate(1.08)' },
  { id: 'gold', name: '仿古哑光鎏金', filter: 'sepia(0.18) contrast(1.08) saturate(1.18)' },
  { id: 'matte', name: '高雅哑光特种纸', filter: 'contrast(0.98) brightness(1.03) saturate(0.92)' },
];

const LIGHT_DIRECTIONS = [
  { id: 'top-left', label: '左上 45° 主光', x: 24, y: 20, shadowX: 16, shadowY: 22 },
  { id: 'top', label: '顶光漫反射', x: 50, y: 12, shadowX: 0, shadowY: 24 },
  { id: 'right-rim', label: '右侧轮廓光', x: 82, y: 30, shadowX: -18, shadowY: 18 },
  { id: 'spot', label: '展柜聚光灯', x: 50, y: 38, shadowX: 0, shadowY: 16 },
];

export const MultiImageLightingPanel: React.FC<MultiImageLightingPanelProps> = ({
  task,
  defaultSubjectImage,
  onSaveAsConcept,
  onOpenLightbox,
  onNotify,
}) => {
  const [subjectImg, setSubjectImg] = useState<string>(defaultSubjectImage || task.artifactImage);
  const [subjectName, setSubjectName] = useState<string>('当前项目主体');
  const [customBgImg, setCustomBgImg] = useState<string | null>(null);
  const [customBgName, setCustomBgName] = useState<string>('');
  const [sceneId, setSceneId] = useState<string>(SCENE_PRESETS[0].id);
  const [customMatImg, setCustomMatImg] = useState<string | null>(null);
  const [customMatName, setCustomMatName] = useState<string>('');
  const [materialId, setMaterialId] = useState<string>(MATERIAL_PRESETS[0].id);

  const [lightDirId, setLightDirId] = useState<string>(LIGHT_DIRECTIONS[0].id);
  const [intensity, setIntensity] = useState<number>(72);
  const [warmth, setWarmth] = useState<number>(35);
  const [subjectScale, setSubjectScale] = useState<number>(78);
  const [generating, setGenerating] = useState(false);

  const scene = SCENE_PRESETS.find((s) => s.id === sceneId) ?? SCENE_PRESETS[0];
  const material = MATERIAL_PRESETS.find((m) => m.id === materialId) ?? MATERIAL_PRESETS[0];
  const lightDir = LIGHT_DIRECTIONS.find((l) => l.id === lightDirId) ?? LIGHT_DIRECTIONS[0];

  const loadImage = (src: string): Promise<HTMLImageElement> =>
    new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });

  const renderCompositeToDataUrl = async (size = 2048): Promise<string> => {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return subjectImg;

    // 1. Background
    if (customBgImg) {
      const bg = await loadImage(customBgImg);
      const scale = Math.max(size / bg.width, size / bg.height);
      const dw = bg.width * scale;
      const dh = bg.height * scale;
      ctx.drawImage(bg, (size - dw) / 2, (size - dh) / 2, dw, dh);
    } else {
      const grad = ctx.createRadialGradient(
        (lightDir.x / 100) * size,
        (lightDir.y / 100) * size,
        size * 0.05,
        size * 0.5,
        size * 0.5,
        size * 0.85
      );
      if (sceneId === 'museum-dark') {
        grad.addColorStop(0, '#2F3635');
        grad.addColorStop(0.65, '#171B1A');
        grad.addColorStop(1, '#0C0F0F');
      } else if (sceneId === 'celadon-mist') {
        grad.addColorStop(0, '#F4FAF8');
        grad.addColorStop(0.68, '#DCEAE7');
        grad.addColorStop(1, '#C1D8D3');
      } else if (sceneId === 'stone-table') {
        grad.addColorStop(0, '#ECE7DD');
        grad.addColorStop(0.65, '#D6CEC1');
        grad.addColorStop(1, '#BDB4A3');
      } else {
        grad.addColorStop(0, '#FDFBF6');
        grad.addColorStop(0.65, '#ECE5D8');
        grad.addColorStop(1, '#D6CBB9');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }

    // 2. Subject with drop shadow & material lighting filter
    const subj = await loadImage(subjectImg);
    const maxDim = size * (subjectScale / 100);
    const ratio = Math.min(maxDim / subj.width, maxDim / subj.height);
    const sw = subj.width * ratio;
    const sh = subj.height * ratio;
    const sx = (size - sw) / 2;
    const sy = (size - sh) / 2;

    ctx.save();
    ctx.shadowColor = sceneId === 'museum-dark' ? 'rgba(0,0,0,0.68)' : 'rgba(20,24,28,0.28)';
    ctx.shadowBlur = size * 0.045;
    ctx.shadowOffsetX = (lightDir.shadowX / 500) * size;
    ctx.shadowOffsetY = (lightDir.shadowY / 500) * size;
    const brightness = 0.86 + (intensity / 100) * 0.28;
    ctx.filter = `${material.filter} brightness(${brightness.toFixed(2)})`;
    // Rounded framing
    const radius = size * 0.035;
    ctx.beginPath();
    ctx.roundRect(sx, sy, sw, sh, radius);
    ctx.clip();
    ctx.drawImage(subj, sx, sy, sw, sh);
    ctx.restore();

    // 3. Directional specular lighting overlay
    const lightGrad = ctx.createRadialGradient(
      (lightDir.x / 100) * size,
      (lightDir.y / 100) * size,
      size * 0.02,
      (lightDir.x / 100) * size,
      (lightDir.y / 100) * size,
      size * 0.72
    );
    const alpha = (intensity / 100) * 0.34;
    const warmR = 255;
    const warmG = Math.round(248 - warmth * 0.35);
    const warmB = Math.round(245 - warmth * 0.9);
    lightGrad.addColorStop(0, `rgba(${warmR},${warmG},${warmB},${alpha.toFixed(2)})`);
    lightGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = lightGrad;
    ctx.fillRect(0, 0, size, size);

    // 4. Optional subtle material texture blend
    if (customMatImg) {
      try {
        const mat = await loadImage(customMatImg);
        ctx.save();
        ctx.globalAlpha = 0.14;
        ctx.globalCompositeOperation = 'overlay';
        ctx.drawImage(mat, sx, sy, sw, sh);
        ctx.restore();
      } catch {
        // ignore texture failure
      }
    }

    return canvas.toDataURL('image/png');
  };

  const handleRunFusion = () => {
    setGenerating(true);
    setTimeout(async () => {
      try {
        const dataUrl = await renderCompositeToDataUrl(1536);
        const prompt = `Liblib 多图融图打光 · 主体(${subjectName}) + 场景(${customBgName || scene.name}) + 材质(${customMatName || material.name}) + ${lightDir.label}(强度${intensity}%)`;
        onSaveAsConcept(dataUrl, `融图打光 · ${lightDir.label}`, prompt);
      } catch {
        onNotify('融图合成失败，请检查图片格式');
      } finally {
        setGenerating(false);
      }
    }, 850);
  };

  const handleDownloadHighRes = async () => {
    try {
      const dataUrl = await renderCompositeToDataUrl(2048);
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `${task.code}_Liblib多图融图打光_2K.png`;
      a.click();
      onNotify('已导出 2048px 高清融图打光成品 PNG');
    } catch {
      onNotify('导出失败，请重试');
    }
  };

  const warmOverlay = `rgba(255, ${Math.round(245 - warmth * 0.35)}, ${Math.round(240 - warmth * 0.95)}, ${((intensity / 100) * 0.36).toFixed(2)})`;

  return (
    <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
      {/* Left: Multi-Image Inputs & Lighting Controls */}
      <div className="w-full lg:w-[340px] shrink-0 bg-white border-r border-black/[0.07] p-5 overflow-y-auto space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-[#111318]">多图融图打光</h2>
            <p className="text-[11px] text-[#868C98] mt-0.5">主体 + 场景 + 材质参考图联合布光</p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setSubjectImg(defaultSubjectImage || task.artifactImage);
                setSubjectName('当前项目主体');
                setCustomBgImg(null);
                setCustomBgName('');
                setSceneId(SCENE_PRESETS[0].id);
                setCustomMatImg(null);
                setCustomMatName('');
                setMaterialId(MATERIAL_PRESETS[0].id);
                setLightDirId(LIGHT_DIRECTIONS[0].id);
                setIntensity(72);
                setWarmth(35);
                setSubjectScale(78);
                onNotify('已重置融图与布光参数');
              }}
              className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-md border border-black/[0.08] text-[#525866] hover:text-[#111318] hover:bg-[#F5F6F8] cursor-pointer"
              title="恢复默认场景与灯光参数"
            >
              <RotateCcw className="w-3 h-3" /> 重置
            </button>
            <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-[#EBF5F4] text-[#0F5F5B]">
              Liblib IC-Light
            </span>
          </div>
        </div>

        {/* Image Slot 1: Subject */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[#525866]">1. 产品主体图</span>
            <label className="inline-flex items-center gap-1 text-[11px] text-[#0F5F5B] hover:underline cursor-pointer">
              <Upload className="w-3 h-3" /> 更换主体
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    setSubjectImg(URL.createObjectURL(f));
                    setSubjectName(f.name);
                  }
                  e.target.value = '';
                }}
              />
            </label>
          </div>
          <div className="flex items-center gap-2.5 p-2 rounded-xl border border-black/[0.07] bg-[#FAFBFD]">
            <img
              src={subjectImg}
              alt="主体"
              onClick={() => onOpenLightbox(subjectImg, `主体图 · ${subjectName}`)}
              className="w-11 h-11 rounded-lg object-cover border border-black/[0.06] cursor-zoom-in shrink-0"
            />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-medium text-[#111318] truncate">{subjectName}</div>
              <div className="flex items-center gap-2 mt-1">
                <button
                  type="button"
                  onClick={() => onOpenLightbox(subjectImg, `主体图 · ${subjectName}`)}
                  className="text-[10px] text-[#0F5F5B] hover:underline cursor-pointer"
                >
                  看原图
                </button>
                {subjectImg !== (defaultSubjectImage || task.artifactImage) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSubjectImg(defaultSubjectImage || task.artifactImage);
                      setSubjectName('当前项目主体');
                    }}
                    className="text-[10px] text-[#868C98] hover:text-[#111318] cursor-pointer"
                  >
                    恢复默认
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Image Slot 2: Background Scene */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[#525866]">2. 场景 / 背景参考</span>
            <label className="inline-flex items-center gap-1 text-[11px] text-[#0F5F5B] hover:underline cursor-pointer">
              <Upload className="w-3 h-3" /> 上传背景图
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    setCustomBgImg(URL.createObjectURL(f));
                    setCustomBgName(f.name);
                  }
                  e.target.value = '';
                }}
              />
            </label>
          </div>
          {customBgImg ? (
            <div className="flex items-center justify-between gap-2 p-2 rounded-xl border border-[#0F5F5B]/40 bg-[#EBF5F4]/40">
              <div className="flex items-center gap-2 min-w-0">
                <img
                  src={customBgImg}
                  alt="背景"
                  onClick={() => onOpenLightbox(customBgImg, `场景参考 · ${customBgName}`)}
                  className="w-10 h-10 rounded-lg object-cover cursor-zoom-in shrink-0"
                />
                <span className="text-[11px] font-medium text-[#111318] truncate">{customBgName}</span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onOpenLightbox(customBgImg, `场景参考 · ${customBgName}`)}
                  className="p-1 text-[#0F5F5B] hover:bg-white rounded cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCustomBgImg(null);
                    setCustomBgName('');
                  }}
                  className="p-1 text-[#868C98] hover:text-[#B91C1C] hover:bg-white rounded cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-1.5">
              {SCENE_PRESETS.map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => setSceneId(sc.id)}
                  className={`px-2.5 py-2 rounded-xl border text-left text-[11px] font-medium cursor-pointer transition-all flex items-center gap-2 ${
                    sceneId === sc.id
                      ? 'border-[#0F5F5B] bg-[#EBF5F4]/60 text-[#0F5F5B]'
                      : 'border-black/[0.07] bg-white text-[#525866] hover:border-black/20'
                  }`}
                >
                  <span
                    className="w-4 h-4 rounded-md border border-black/10 shrink-0"
                    style={{ background: sc.bg }}
                  />
                  <span className="truncate">{sc.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Image Slot 3: Material / Texture Reference */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[#525866]">3. 材质质感参考（选填）</span>
            <label className="inline-flex items-center gap-1 text-[11px] text-[#0F5F5B] hover:underline cursor-pointer">
              <Upload className="w-3 h-3" /> 上传材质图
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    setCustomMatImg(URL.createObjectURL(f));
                    setCustomMatName(f.name);
                  }
                  e.target.value = '';
                }}
              />
            </label>
          </div>
          {customMatImg ? (
            <div className="flex items-center justify-between gap-2 p-2 rounded-xl border border-[#0F5F5B]/40 bg-[#EBF5F4]/40">
              <div className="flex items-center gap-2 min-w-0">
                <img
                  src={customMatImg}
                  alt="材质"
                  onClick={() => onOpenLightbox(customMatImg, `材质参考 · ${customMatName}`)}
                  className="w-9 h-9 rounded-lg object-cover cursor-zoom-in shrink-0"
                />
                <span className="text-[11px] font-medium text-[#111318] truncate">{customMatName}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCustomMatImg(null);
                  setCustomMatName('');
                }}
                className="p-1 text-[#868C98] hover:text-[#B91C1C] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-1.5">
              {MATERIAL_PRESETS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMaterialId(m.id)}
                  className={`py-1.5 px-2 rounded-lg border text-[11px] font-medium cursor-pointer transition-all truncate ${
                    materialId === m.id
                      ? 'border-[#0F5F5B] bg-[#EBF5F4] text-[#0F5F5B]'
                      : 'border-black/[0.08] text-[#525866] hover:border-black/20'
                  }`}
                >
                  {m.name}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Directional Lighting Rig */}
        <div className="space-y-3 pt-2 border-t border-black/[0.06]">
          <div className="text-xs font-medium text-[#525866] flex items-center gap-1.5">
            <Sun className="w-3.5 h-3.5 text-[#A97C36]" /> 光源方向与强度
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {LIGHT_DIRECTIONS.map((dir) => (
              <button
                key={dir.id}
                type="button"
                onClick={() => setLightDirId(dir.id)}
                className={`py-1.5 px-2.5 rounded-lg border text-[11px] font-medium cursor-pointer transition-all ${
                  lightDirId === dir.id
                    ? 'border-[#111318] bg-[#111318] text-white'
                    : 'border-black/[0.08] text-[#525866] hover:border-black/20'
                }`}
              >
                {dir.label}
              </button>
            ))}
          </div>

          <div className="space-y-2 text-[11px]">
            <div className="flex justify-between text-[#525866]">
              <span>主光强度</span>
              <span className="font-mono text-[#0F5F5B]">{intensity}%</span>
            </div>
            <input
              type="range"
              min={20}
              max={100}
              value={intensity}
              onChange={(e) => setIntensity(Number(e.target.value))}
              className="w-full accent-[#0F5F5B]"
            />

            <div className="flex justify-between text-[#525866]">
              <span>色温（冷白 ↔ 暖金）</span>
              <span className="font-mono text-[#A97C36]">{warmth}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={warmth}
              onChange={(e) => setWarmth(Number(e.target.value))}
              className="w-full accent-[#A97C36]"
            />

            <div className="flex justify-between text-[#525866]">
              <span>主体占比</span>
              <span className="font-mono text-[#525866]">{subjectScale}%</span>
            </div>
            <input
              type="range"
              min={55}
              max={92}
              value={subjectScale}
              onChange={(e) => setSubjectScale(Number(e.target.value))}
              className="w-full accent-[#0F5F5B]"
            />
          </div>
        </div>

        <div className="space-y-2 pt-1">
          <button
            type="button"
            disabled={generating}
            onClick={handleRunFusion}
            className="w-full py-2.5 rounded-xl bg-[#0F5F5B] hover:bg-[#0B4A47] text-white text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60"
          >
            {generating ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Plus className="w-4 h-4" />
            )}
            {generating ? 'Liblib 融图打光合成中...' : '生成并保存为概念方案'}
          </button>
          <button
            type="button"
            onClick={handleDownloadHighRes}
            className="w-full py-2 rounded-xl border border-black/[0.1] bg-white hover:bg-[#F5F6F8] text-xs font-medium text-[#111318] flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#0F5F5B]" />
            导出 2K 高清融图 PNG (PS)
          </button>
        </div>
      </div>

      {/* Right: Real-Time Studio Preview Canvas */}
      <div className="flex-1 bg-studio-grid p-6 lg:p-10 flex flex-col items-center justify-center overflow-y-auto">
        <div className="w-full max-w-[min(74vh,820px)] space-y-3">
          <div className="flex items-center justify-between text-xs text-[#525866]">
            <span className="inline-flex items-center gap-1.5 font-medium text-[#111318]">
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#0F5F5B]" />
              实时融图打光预览
            </span>
            <span className="text-[11px] text-[#868C98]">
              {lightDir.label} · {customBgName || scene.name}
            </span>
          </div>

          <div
            className="relative aspect-square w-full rounded-2xl overflow-hidden shadow-[0_18px_50px_rgba(16,24,40,0.14)] border border-black/[0.08] flex items-center justify-center"
            style={{
              background: customBgImg ? undefined : scene.bg,
            }}
          >
            {customBgImg && (
              <img
                src={customBgImg}
                alt="自定义背景"
                className="absolute inset-0 w-full h-full object-cover"
              />
            )}

            {/* Subject Image with dynamic scale, shadow, material filter */}
            <div
              className="relative rounded-2xl overflow-hidden transition-all duration-200"
              style={{
                width: `${subjectScale}%`,
                height: `${subjectScale}%`,
                boxShadow: `${lightDir.shadowX}px ${lightDir.shadowY}px 42px ${
                  sceneId === 'museum-dark' ? 'rgba(0,0,0,0.72)' : 'rgba(16,24,40,0.24)'
                }`,
              }}
            >
              <img
                src={subjectImg}
                alt="融图主体"
                className="w-full h-full object-cover"
                style={{
                  filter: `${material.filter} brightness(${(0.86 + (intensity / 100) * 0.28).toFixed(2)})`,
                }}
              />
              {customMatImg && (
                <img
                  src={customMatImg}
                  alt="材质纹理"
                  className="absolute inset-0 w-full h-full object-cover opacity-20 mix-blend-overlay pointer-events-none"
                />
              )}
            </div>

            {/* Dynamic Directional Specular Light Overlay */}
            <div
              className="absolute inset-0 pointer-events-none transition-all duration-200"
              style={{
                background: `radial-gradient(circle at ${lightDir.x}% ${lightDir.y}%, ${warmOverlay} 0%, transparent 70%)`,
              }}
            />

            {/* Light Source Position Indicator */}
            <div
              className="absolute w-7 h-7 -ml-3.5 -mt-3.5 rounded-full border border-white/80 bg-[#FDE68A]/50 backdrop-blur-xs flex items-center justify-center pointer-events-none transition-all duration-200 shadow-md"
              style={{ left: `${lightDir.x}%`, top: `${lightDir.y}%` }}
            >
              <Sparkles className="w-3.5 h-3.5 text-white" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
