import { useEffect, useRef, useState } from 'react';
import { assetRoot, collection, loadImage, motifPosition, painting, trace, type Motif, type Point, type Region } from '../utils/bookmarkStudio';

interface SelectionProps {
  motif: Motif | null;
  onChoose: (motif: Motif) => void;
  onComplete: () => void;
  onError: () => void;
}

export function PaintingSelection({ motif, onChoose, onComplete, onError }: SelectionProps) {
  const overlay = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = overlay.current;
    if (!motif || !canvas) return;
    const context = canvas.getContext('2d')!;
    let frame = 0;
    let active = true;
    const [left, top, width, height] = motif.box;
    const path = motif.sweep;
    const duration = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1450;
    loadImage(assetRoot + motif.id + '.webp').then((cutout) => {
      if (!active) return;
      const started = performance.now();
      const brush = document.createElement('canvas');
      brush.width = width;
      brush.height = height;
      const ink = brush.getContext('2d')!;
      const draw = (time: number) => {
        const progress = duration ? Math.min(1, Math.max(0, (time - started) / duration)) : 1;
        const distance = progress * (path.length - 1);
        const index = Math.min(path.length - 2, Math.floor(distance));
        const part = distance - index;
        const x = path[index][0] + (path[index + 1][0] - path[index][0]) * part;
        const y = path[index][1] + (path[index + 1][1] - path[index][1]) * part;
        context.clearRect(0, 0, canvas.width, canvas.height);
        context.fillStyle = 'rgba(20,36,35,' + (.29 * progress) + ')';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.save();
        context.shadowColor = 'white';
        context.shadowBlur = 12 * progress;
        context.drawImage(cutout, left, top, width, height);
        context.restore();
        ink.clearRect(0, 0, width, height);
        ink.save();
        ink.drawImage(cutout, 0, 0, width, height);
        ink.globalCompositeOperation = 'source-in';
        ink.strokeStyle = ink.fillStyle = '#05ebc1';
        ink.lineJoin = ink.lineCap = 'round';
        ink.lineWidth = width * .29;
        ink.beginPath();
        for (let cursor = 0; cursor <= index; cursor++) {
          ink.lineTo(path[cursor][0] - left, path[cursor][1] - top);
        }
        ink.lineTo(x - left, y - top);
        ink.stroke();
        ink.restore();
        context.globalAlpha = .74 * Math.min(1, 5 * (1 - progress));
        context.drawImage(brush, left, top);
        context.globalAlpha = 1;
        if (progress < 1) {
          context.beginPath();
          context.arc(x, y, width * .077, 0, Math.PI * 2);
          context.fillStyle = 'rgba(0,108,90,.5)';
          context.fill();
          context.strokeStyle = '#fff';
          context.lineWidth = 4;
          context.stroke();
          frame = requestAnimationFrame(draw);
        } else {
          onComplete();
        }
      };
      frame = requestAnimationFrame(draw);
    }).catch(() => { if (active) onError(); });
    return () => {
      active = false;
      cancelAnimationFrame(frame);
      context.clearRect(0, 0, canvas.width, canvas.height);
    };
  }, [motif, onComplete, onError]);

  return <div className="bookmark-painting">
    <img src={painting} alt="清代苏州木版画《莲花和鸟》" onError={onError} />
    <canvas ref={overlay} width={1360} height={1090} aria-hidden="true" />
    {collection.map(item =>
      <button type="button" key={item.id} title={'自动涂抹' + item.name}
        aria-label={'在原画上选择' + item.name}
        onClick={() => onChoose(item)}
        style={motifPosition(item)} />)}
  </div>;
}

interface ManualProps {
  image: HTMLImageElement;
  regions: Region[];
  erase: boolean;
  add: (region: Region) => void;
}

export function ManualSelection({ image, regions, erase, add }: ManualProps) {
  const source = useRef<HTMLCanvasElement>(null);
  const [stroke, setStroke] = useState<Point[]>([]);
  const drag = useRef<Point[] | null>(null);

  useEffect(() => {
    const canvas = source.current!;
    const ratio = Math.min(1, 800 / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * ratio));
    canvas.height = Math.max(1, Math.round(image.height * ratio));
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const highlight = document.createElement('canvas');
    highlight.width = canvas.width;
    highlight.height = canvas.height;
    const overlay = highlight.getContext('2d')!;
    for (const region of [...regions, { points: stroke, erase }]) {
      if (!region.points.length) continue;
      overlay.globalCompositeOperation = region.erase ? 'destination-out' : 'source-over';
      trace(overlay, region.points);
      overlay.fillStyle = '#19bfad';
      overlay.fill();
    }
    context.globalAlpha = .48;
    context.drawImage(highlight, 0, 0);
    context.globalAlpha = 1;
    if (stroke.length) {
      trace(context, stroke);
      context.strokeStyle = 'white';
      context.lineWidth = 2;
      context.stroke();
    }
  }, [image, regions, stroke, erase]);

  function point(event: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = event.currentTarget;
    const bounds = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - bounds.left) * canvas.width / bounds.width,
      y: (event.clientY - bounds.top) * canvas.height / bounds.height,
    };
  }

  return <canvas ref={source} aria-label="原图选区" className="mx-auto max-h-[55vh] max-w-full touch-none cursor-crosshair"
    onPointerDown={event => {
      if (!event.isPrimary || event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current = [point(event)];
      setStroke([...drag.current]);
    }}
    onPointerMove={event => {
      if (!event.isPrimary || !drag.current) return;
      drag.current.push(point(event));
      setStroke([...drag.current]);
    }}
    onPointerUp={event => {
      if (!event.isPrimary || !drag.current) return;
      const points = [...drag.current, point(event)];
      if (points.length >= 3) add({ points, erase });
      drag.current = null;
      setStroke([]);
    }}
    onPointerCancel={() => { drag.current = null; setStroke([]); }} />;
}
