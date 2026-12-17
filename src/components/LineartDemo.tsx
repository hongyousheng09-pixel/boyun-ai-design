import { useEffect, useRef, useState } from 'react';

interface Props {
  source: string;
  color: string;
  onAdopt: (image: string, base: string, motif: string, scale: number) => void;
}

export function LineartDemo({ source, color, onAdopt }: Props) {
  const [open, setOpen] = useState(false);
  const [scale, setScale] = useState(80);
  const [ink, setInk] = useState<HTMLCanvasElement | null>(null);
  const [error, setError] = useState('');
  const preview = useRef<HTMLCanvasElement>(null);
  const inkPreview = useRef<HTMLCanvasElement>(null);
  const layers = useRef<{ base: HTMLCanvasElement; motif: HTMLCanvasElement } | null>(null);

  useEffect(() => {
    setInk(null);
    setError('');
    if (!open || !source) return;
    let active = true;
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => {
      if (!active) return;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 512;
        const context = canvas.getContext('2d')!;
        const ratio = Math.min(512 / image.width, 512 / image.height);
        const width = image.width * ratio;
        const height = image.height * ratio;
        context.drawImage(image, (512 - width) / 2, (512 - height) / 2, width, height);
        const pixels = context.getImageData(0, 0, 512, 512);
        const data = pixels.data;
        for (let offset = 0; offset < data.length; offset += 4) {
          const light = (data[offset] * 0.299 + data[offset + 1] * 0.587 + data[offset + 2] * 0.114) / 255;
          data[offset + 3] = Math.round(data[offset + 3] * (1 - light));
          data[offset] = data[offset + 1] = data[offset + 2] = 32;
        }
        context.putImageData(pixels, 0, 0);
        setInk(canvas);
      } catch { setError('无法读取线稿像素，请换用本地项目素材。'); }
    };
    image.onerror = () => { if (active) setError('线稿未能载入'); };
    image.src = source;
    return () => { active = false; };
  }, [open, source]);

  useEffect(() => {
    layers.current = null;
    if (!ink || !preview.current) return;
    const inkContext = inkPreview.current?.getContext('2d');
    inkContext?.clearRect(0, 0, 512, 512);
    inkContext?.drawImage(ink, 0, 0);
    const base = document.createElement('canvas');
    base.width = base.height = 512;
    const context = base.getContext('2d')!;
    context.fillStyle = color;
    context.beginPath();
    context.roundRect(24, 24, 464, 464, 32);
    context.fill();
    const motif = document.createElement('canvas');
    motif.width = motif.height = 512;
    const size = 464 * scale / 100;
    motif.getContext('2d')!.drawImage(ink, (512 - size) / 2, (512 - size) / 2, size, size);
    const output = preview.current.getContext('2d')!;
    output.clearRect(0, 0, 512, 512);
    output.drawImage(base, 0, 0);
    output.drawImage(motif, 0, 0);
    layers.current = { base, motif };
  }, [ink, color, scale]);

  return <section className="rounded-xl border border-black/10 p-3 text-xs space-y-2">
    <button type="button" aria-expanded={open} className="font-medium text-[#135B56]" onClick={() => setOpen(!open)}>即梦接入流程演示 · 本地制样</button>
    {open && <>
      <p>读取项目线稿，按亮度提取透明纹样，再与项目色卡底板合成。全程在浏览器计算。</p>
      {source && <img src={source} alt="本次输入线稿" className="h-16 mx-auto object-contain" />}
      <p role="status">{error || (!source ? '请先提取线稿' : ink ? '透明纹样已提取 · 512 × 512 px' : '正在读取线稿…')}</p>
      {ink && <><figure><canvas ref={inkPreview} width={512} height={512} aria-label="透明纹样" className="h-20 mx-auto bg-checkerboard" /><figcaption>提取的透明通道</figcaption></figure>
        <canvas ref={preview} width={512} height={512} aria-label="纹样底板合成结果" className="w-full bg-checkerboard" />
        <label className="block">纹样尺寸 {scale}% <input type="range" min="40" max="100" value={scale} onChange={event => setScale(Number(event.target.value))} /></label>
        <button className="text-[#135B56] font-medium" onClick={() => {
          if (layers.current && preview.current) onAdopt(preview.current.toDataURL(), layers.current.base.toDataURL(), layers.current.motif.toDataURL(), scale);
        }}>保存为本地候选方案</button></>}
    </>}
  </section>;
}
