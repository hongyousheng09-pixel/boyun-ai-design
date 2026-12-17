import React, { useEffect, useRef, useState } from 'react';
import { Check, Download, Grid, Loader2, PlusCircle, RotateCw, X } from 'lucide-react';
import { api } from '../../api';

interface PatternMockupModalProps {
  sourceImageUrl: string;
  sourceTitle: string;
  paletteHexes: string[];
  reviewOnlyMode: boolean;
  onAddMockupToCanvas: (imageUrl: string, title: string) => void;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

type MockupCarrier = 'tile' | 'scarf' | 'box' | 'cup' | 'tote' | 'phone';

const CARRIERS: { id: MockupCarrier; label: string; sub: string }[] = [
  { id: 'tile', label: '四方连续原图', sub: '印刷/花纸母版' },
  { id: 'scarf', label: '真丝方巾', sub: '90×90cm 丝巾' },
  { id: 'box', label: '精装礼盒', sub: '烫金包装盒面' },
  { id: 'cup', label: '文创茶杯', sub: '杯身花纸绕贴' },
  { id: 'tote', label: '帆布托特包', sub: '馆藏走量周边' },
  { id: 'phone', label: '文创手机壳', sub: '年轻潮玩爆款' },
];

const BG_THEMES = [
  { name: '宣纸暖白', hex: '#F5EFE3' },
  { name: '故宫朱红', hex: '#8F2921' },
  { name: '汝窑天青', hex: '#DDE8E5' },
  { name: '墨绿暗金', hex: '#172C28' },
  { name: '青花靛蓝', hex: '#1B3458' },
  { name: '玄墨黑金', hex: '#1C1B19' },
];

export const PatternMockupModal: React.FC<PatternMockupModalProps> = ({
  sourceImageUrl,
  sourceTitle,
  paletteHexes,
  reviewOnlyMode,
  onAddMockupToCanvas,
  onClose,
  onNotify,
}) => {
  const [carrier, setCarrier] = useState<MockupCarrier>('scarf');
  const [bgColor, setBgColor] = useState<string>('#172C28');
  const [tileCount, setTileCount] = useState<number>(3);
  const [rotation, setRotation] = useState<number>(0);
  const [mirrorGrid, setMirrorGrid] = useState<boolean>(true);
  const [patternOpacity, setPatternOpacity] = useState<number>(92);
  const [saving, setSaving] = useState(false);
  const [savedOk, setSavedOk] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgLoaded(false);
    setImgError(false);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      imgRef.current = img;
      setImgLoaded(true);
    };
    img.onerror = () => {
      setImgError(true);
    };
    img.src = sourceImageUrl;
  }, [sourceImageUrl]);

  useEffect(() => {
    if (!imgLoaded || !imgRef.current || !canvasRef.current) return;
    const cvs = canvasRef.current;
    const ctx = cvs.getContext('2d');
    if (!ctx) return;

    const W = 760;
    const H = 760;
    cvs.width = W;
    cvs.height = H;

    // 1. Render seamless repeat pattern onto an offscreen tile canvas
    const patCanvas = document.createElement('canvas');
    patCanvas.width = W;
    patCanvas.height = H;
    const pctx = patCanvas.getContext('2d')!;
    pctx.fillStyle = bgColor;
    pctx.fillRect(0, 0, W, H);

    const cell = W / tileCount;
    const img = imgRef.current;
    pctx.save();
    pctx.globalAlpha = patternOpacity / 100;
    for (let row = -1; row <= tileCount + 1; row++) {
      for (let col = -1; col <= tileCount + 1; col++) {
        pctx.save();
        const cx = (col + 0.5) * cell;
        const cy = (row + 0.5) * cell;
        pctx.translate(cx, cy);
        if (rotation !== 0) pctx.rotate((rotation * Math.PI) / 180);
        if (mirrorGrid) {
          const sx = col % 2 === 0 ? 1 : -1;
          const sy = row % 2 === 0 ? 1 : -1;
          pctx.scale(sx, sy);
        }
        const pad = cell * 0.08;
        pctx.drawImage(img, -cell / 2 + pad, -cell / 2 + pad, cell - pad * 2, cell - pad * 2);
        pctx.restore();
      }
    }
    pctx.restore();

    // 2. Render chosen real product carrier mockup
    ctx.clearRect(0, 0, W, H);
    if (carrier === 'tile') {
      ctx.drawImage(patCanvas, 0, 0);
      return;
    }

    // Soft studio backdrop
    const grad = ctx.createRadialGradient(W * 0.5, H * 0.45, 40, W * 0.5, H * 0.5, W * 0.72);
    grad.addColorStop(0, '#FAF8F3');
    grad.addColorStop(1, '#E6E1D6');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    if (carrier === 'scarf') {
      ctx.save();
      ctx.shadowColor = 'rgba(26,24,20,0.24)';
      ctx.shadowBlur = 36;
      ctx.shadowOffsetY = 18;
      ctx.fillStyle = bgColor;
      ctx.fillRect(100, 100, 560, 560);
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.rect(100, 100, 560, 560);
      ctx.clip();
      ctx.drawImage(patCanvas, 100, 100, 560, 560);

      // Silk satin diagonal sheen & woven border frame
      const sheen = ctx.createLinearGradient(100, 100, 660, 660);
      sheen.addColorStop(0, 'rgba(255,255,255,0.18)');
      sheen.addColorStop(0.35, 'rgba(0,0,0,0.06)');
      sheen.addColorStop(0.55, 'rgba(255,255,255,0.15)');
      sheen.addColorStop(0.8, 'rgba(0,0,0,0.12)');
      sheen.addColorStop(1, 'rgba(255,255,255,0.08)');
      ctx.fillStyle = sheen;
      ctx.fillRect(100, 100, 560, 560);

      ctx.strokeStyle = '#D4AF6A';
      ctx.lineWidth = 8;
      ctx.strokeRect(122, 122, 516, 516);
      ctx.lineWidth = 2;
      ctx.strokeRect(136, 136, 488, 488);
      ctx.restore();
    } else if (carrier === 'box') {
      // Luxury rigid gift box top + 3D side lip
      ctx.save();
      ctx.shadowColor = 'rgba(26,24,20,0.28)';
      ctx.shadowBlur = 42;
      ctx.shadowOffsetY = 22;
      ctx.fillStyle = bgColor;
      ctx.beginPath();
      ctx.roundRect(130, 110, 500, 500, 10);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(130, 110, 500, 500, 10);
      ctx.clip();
      ctx.drawImage(patCanvas, 130, 110, 500, 500);
      // Center gold foil belly band
      ctx.fillStyle = 'rgba(18, 22, 20, 0.72)';
      ctx.fillRect(130, 315, 500, 96);
      ctx.strokeStyle = '#D4AF6A';
      ctx.lineWidth = 2;
      ctx.strokeRect(130, 317, 500, 92);
      ctx.fillStyle = '#F6EBD4';
      ctx.font = 'bold 28px "Songti SC", "STSong", serif';
      ctx.textAlign = 'center';
      ctx.fillText(sourceTitle.slice(0, 12), 380, 368);
      ctx.fillStyle = '#D4AF6A';
      ctx.font = '13px sans-serif';
      ctx.fillText('MUSEUM CULTURAL COLLECTION · 馆藏联名典藏', 380, 394);
      ctx.restore();

      // Box lower rim shadow
      ctx.fillStyle = 'rgba(0,0,0,0.24)';
      ctx.fillRect(138, 610, 484, 34);
    } else if (carrier === 'cup') {
      // Ceramic mug silhouette + curved cylindrical shading
      ctx.save();
      ctx.strokeStyle = '#EFECE5';
      ctx.lineWidth = 26;
      ctx.beginPath();
      ctx.arc(545, 385, 86, -Math.PI * 0.42, Math.PI * 0.42);
      ctx.stroke();

      ctx.shadowColor = 'rgba(26,24,20,0.22)';
      ctx.shadowBlur = 32;
      ctx.shadowOffsetY = 18;
      ctx.fillStyle = '#FAF8F3';
      ctx.beginPath();
      ctx.roundRect(195, 165, 345, 435, [22, 22, 42, 42]);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(195, 165, 345, 435, [22, 22, 42, 42]);
      ctx.clip();
      ctx.drawImage(patCanvas, 195, 220, 345, 330);
      // Gold rim & foot bands
      ctx.fillStyle = '#D4AF6A';
      ctx.fillRect(195, 165, 345, 12);
      ctx.fillRect(195, 550, 345, 6);
      // Cylindrical highlight/shadow
      const cyl = ctx.createLinearGradient(195, 0, 540, 0);
      cyl.addColorStop(0, 'rgba(0,0,0,0.22)');
      cyl.addColorStop(0.24, 'rgba(255,255,255,0.24)');
      cyl.addColorStop(0.52, 'rgba(255,255,255,0.03)');
      cyl.addColorStop(0.84, 'rgba(0,0,0,0.14)');
      cyl.addColorStop(1, 'rgba(0,0,0,0.32)');
      ctx.fillStyle = cyl;
      ctx.fillRect(195, 165, 345, 435);
      ctx.restore();
    } else if (carrier === 'tote') {
      // Canvas Tote Bag handles
      ctx.save();
      ctx.strokeStyle = '#CFC5B3';
      ctx.lineWidth = 22;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(275, 240);
      ctx.bezierCurveTo(275, 85, 485, 85, 485, 240);
      ctx.stroke();

      ctx.shadowColor = 'rgba(26,24,20,0.22)';
      ctx.shadowBlur = 32;
      ctx.shadowOffsetY = 16;
      ctx.fillStyle = '#EFE9DD';
      ctx.beginPath();
      ctx.roundRect(175, 225, 410, 445, [8, 8, 22, 22]);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(205, 265, 350, 365, 6);
      ctx.clip();
      ctx.drawImage(patCanvas, 205, 265, 350, 365);
      const fabricShadow = ctx.createLinearGradient(205, 265, 555, 630);
      fabricShadow.addColorStop(0, 'rgba(255,255,255,0.08)');
      fabricShadow.addColorStop(0.5, 'rgba(0,0,0,0.06)');
      fabricShadow.addColorStop(1, 'rgba(0,0,0,0.14)');
      ctx.fillStyle = fabricShadow;
      ctx.fillRect(205, 265, 350, 365);
      ctx.restore();
    } else if (carrier === 'phone') {
      ctx.save();
      ctx.shadowColor = 'rgba(26,24,20,0.28)';
      ctx.shadowBlur = 36;
      ctx.shadowOffsetY = 20;
      ctx.fillStyle = '#1E1F21';
      ctx.beginPath();
      ctx.roundRect(230, 86, 300, 588, 46);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(236, 92, 288, 576, 42);
      ctx.clip();
      ctx.drawImage(patCanvas, 236, 92, 288, 576);
      const gloss = ctx.createLinearGradient(236, 92, 524, 668);
      gloss.addColorStop(0, 'rgba(255,255,255,0.18)');
      gloss.addColorStop(0.45, 'rgba(255,255,255,0.0)');
      gloss.addColorStop(1, 'rgba(0,0,0,0.16)');
      ctx.fillStyle = gloss;
      ctx.fillRect(236, 92, 288, 576);
      ctx.restore();

      // Camera island
      ctx.fillStyle = '#1A1B1D';
      ctx.beginPath();
      ctx.roundRect(256, 114, 114, 118, 26);
      ctx.fill();
      ctx.strokeStyle = 'rgba(212,175,106,0.55)';
      ctx.lineWidth = 2;
      ctx.stroke();
      [
        [288, 146],
        [288, 198],
        [338, 172],
      ].forEach(([cx, cy]) => {
        ctx.fillStyle = '#0D0E10';
        ctx.beginPath();
        ctx.arc(cx, cy, 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#383A40';
        ctx.lineWidth = 3;
        ctx.stroke();
      });
    }
  }, [imgLoaded, carrier, bgColor, tileCount, rotation, mirrorGrid, patternOpacity, sourceTitle]);

  const handleDownload = () => {
    if (!canvasRef.current) return;
    const url = canvasRef.current.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    const cLabel = CARRIERS.find((c) => c.id === carrier)?.label || '纹样';
    a.download = `${sourceTitle.slice(0, 14)}-${cLabel}.png`;
    a.click();
    onNotify(`已导出高清「${cLabel}」PNG 图`);
  };

  const handleAddToCanvas = async () => {
    if (reviewOnlyMode) {
      onNotify('只读审阅模式下不可写入画布');
      return;
    }
    if (!canvasRef.current) return;
    setSaving(true);
    try {
      const dataUrl = canvasRef.current.toDataURL('image/png');
      const cLabel = CARRIERS.find((c) => c.id === carrier)?.label || '四方纹样';
      const uploaded = await api.uploadDataUrl(dataUrl, `pattern-${carrier}-${Date.now()}.png`);
      onAddMockupToCanvas(uploaded.url, `${sourceTitle.slice(0, 10)} · ${cLabel}`);
      setSavedOk(true);
      setTimeout(() => {
        setSavedOk(false);
        onClose();
      }, 600);
    } catch (err) {
      onNotify(err instanceof Error ? `保存到画布失败：${err.message}` : '保存到画布失败');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4">
      <div className="w-full max-w-[980px] max-h-[90vh] bg-white rounded-2xl shadow-2xl border border-black/10 overflow-hidden flex flex-col">
        <div className="h-12 px-4 border-b border-black/[0.07] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[#135B56]/10 text-[#135B56] text-xs font-semibold">
              <Grid className="w-3.5 h-3.5" />
              四方连续纹样 & 实物样机工坊
            </span>
            <span className="text-xs text-[#6B7280] truncate max-w-[300px]">源自：{sourceTitle}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-lg hover:bg-black/5 flex items-center justify-center text-[#6B7280] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 flex flex-col md:flex-row">
          {/* Left Controls */}
          <div className="w-full md:w-[290px] shrink-0 border-r border-black/[0.07] p-4 overflow-y-auto space-y-4 bg-[#FAF9F6]">
            <div>
              <div className="text-xs font-semibold text-[#1A1D1C] mb-2">实时切换文创载体</div>
              <div className="grid grid-cols-2 gap-1.5">
                {CARRIERS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCarrier(c.id)}
                    className={`p-2 rounded-xl border text-left cursor-pointer transition-all ${
                      carrier === c.id
                        ? 'border-[#135B56] bg-[#135B56]/[0.06] text-[#135B56]'
                        : 'border-black/[0.08] bg-white hover:border-[#135B56]/40 text-[#1A1D1C]'
                    }`}
                  >
                    <div className="text-xs font-semibold">{c.label}</div>
                    <div className="text-[10px] text-[#868B87]">{c.sub}</div>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold text-[#1A1D1C] mb-2">国风底色与文物色卡</div>
              <div className="grid grid-cols-3 gap-1.5 mb-2">
                {BG_THEMES.map((b) => (
                  <button
                    key={b.name}
                    type="button"
                    onClick={() => setBgColor(b.hex)}
                    className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg border text-[11px] cursor-pointer ${
                      bgColor === b.hex ? 'border-[#135B56] bg-white font-semibold' : 'border-black/[0.08] bg-white/70'
                    }`}
                  >
                    <span className="w-3.5 h-3.5 rounded-full border border-black/15 shrink-0" style={{ backgroundColor: b.hex }} />
                    <span className="truncate">{b.name}</span>
                  </button>
                ))}
              </div>
              {paletteHexes.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] text-[#868B87]">项目色卡:</span>
                  {paletteHexes.slice(0, 5).map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setBgColor(hex)}
                      className="w-5 h-5 rounded-md border border-black/15 cursor-pointer"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-3 pt-2 border-t border-black/[0.06]">
              <div>
                <div className="flex justify-between text-[11px] text-[#545956] mb-1">
                  <span>纹样平铺密度</span>
                  <span className="font-mono">{tileCount} × {tileCount}</span>
                </div>
                <input
                  type="range"
                  min={2}
                  max={6}
                  step={1}
                  value={tileCount}
                  onChange={(e) => setTileCount(Number(e.target.value))}
                  className="w-full accent-[#135B56] cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px] text-[#545956] mb-1">
                  <span className="inline-flex items-center gap-1"><RotateCw className="w-3 h-3" /> 旋转角度</span>
                  <span className="font-mono">{rotation}°</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={180}
                  step={15}
                  value={rotation}
                  onChange={(e) => setRotation(Number(e.target.value))}
                  className="w-full accent-[#135B56] cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px] text-[#545956] mb-1">
                  <span>纹样融合度</span>
                  <span className="font-mono">{patternOpacity}%</span>
                </div>
                <input
                  type="range"
                  min={35}
                  max={100}
                  value={patternOpacity}
                  onChange={(e) => setPatternOpacity(Number(e.target.value))}
                  className="w-full accent-[#135B56] cursor-pointer"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-[#1A1D1C] cursor-pointer">
                <input
                  type="checkbox"
                  checked={mirrorGrid}
                  onChange={(e) => setMirrorGrid(e.target.checked)}
                  className="accent-[#135B56] cursor-pointer"
                />
                镜像对称四方连续（传统织锦排法）
              </label>
            </div>
          </div>

          {/* Right Live Preview */}
          <div className="flex-1 bg-[#ECEAE4] flex flex-col items-center justify-center p-5 min-h-[380px]">
            {imgError ? (
              <div className="text-xs text-[#B91C1C] bg-white px-4 py-3 rounded-xl border border-[#B91C1C]/20">
                源图片加载失败，请确认图片链接有效后重试
              </div>
            ) : (
              <canvas
                ref={canvasRef}
                className="max-w-full max-h-[540px] w-auto h-auto rounded-xl shadow-lg border border-black/10 bg-white"
              />
            )}
          </div>
        </div>

        <div className="h-14 px-4 border-t border-black/[0.07] bg-white flex items-center justify-between">
          <span className="text-[11px] text-[#868B87]">
            纯本地实时渲染，支持直接导印刷母版或将实物样机图放入当前自由画布
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-black/12 text-xs font-medium text-[#1A1D1C] hover:bg-[#FAF8F4] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              下载高清 PNG
            </button>
            <button
              type="button"
              disabled={saving || reviewOnlyMode}
              onClick={() => void handleAddToCanvas()}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[#135B56] hover:bg-[#0F4945] text-white text-xs font-medium cursor-pointer disabled:opacity-45"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : savedOk ? <Check className="w-3.5 h-3.5" /> : <PlusCircle className="w-3.5 h-3.5" />}
              {savedOk ? '已加入画布' : '贴到自由画布'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
