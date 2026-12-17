export type Point = { x: number; y: number };
export type Region = { points: Point[]; erase: boolean };
export type Treatment = '原色元素' | '轮廓线稿' | '对称纹样';

function surface(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

export function trace(context: CanvasRenderingContext2D, points: Point[]) {
  context.beginPath();
  points.forEach(({ x, y }, index) => index ? context.lineTo(x, y) : context.moveTo(x, y));
  context.closePath();
}

export function selectPixels(image: HTMLImageElement, regions: Region[]) {
  const ratio = Math.min(1, 800 / Math.max(image.width, image.height));
  const mask = surface(Math.max(1, Math.round(image.width * ratio)), Math.max(1, Math.round(image.height * ratio)));
  const context = mask.getContext('2d')!;
  for (const region of regions) {
    context.globalCompositeOperation = region.erase ? 'destination-out' : 'source-over';
    trace(context, region.points);
    context.fill();
  }
  context.globalCompositeOperation = 'source-in';
  context.drawImage(image, 0, 0, mask.width, mask.height);
  const pixels = context.getImageData(0, 0, mask.width, mask.height).data;
  let left = mask.width, top = mask.height, right = -1, bottom = -1;
  for (let y = 0; y < mask.height; y++) {
    for (let x = 0; x < mask.width; x++) {
      if (!pixels[(y * mask.width + x) * 4 + 3]) continue;
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
  }
  if (right < left) return null;
  const crop = surface(right - left + 1, bottom - top + 1);
  crop.getContext('2d')!.drawImage(mask, -left, -top);
  return crop;
}

export function treatElement(source: HTMLCanvasElement, treatment: Treatment) {
  const result = surface(source.width * (treatment === '对称纹样' ? 2 : 1), source.height);
  const context = result.getContext('2d')!;
  context.drawImage(source, 0, 0);
  if (treatment === '对称纹样') {
    context.translate(result.width, 0);
    context.scale(-1, 1);
    context.drawImage(source, 0, 0);
  }
  if (treatment === '轮廓线稿') {
    const image = context.getImageData(0, 0, result.width, result.height);
    const original = image.data.slice();
    const luminance = (offset: number) => (original[offset] * .299 + original[offset + 1] * .587 + original[offset + 2] * .114);
    for (let y = 0; y < result.height; y++) {
      for (let x = 0; x < result.width; x++) {
        const offset = (y * result.width + x) * 4;
        const intensity = luminance(offset);
        const strength = Math.max(...[[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].map(([col, row]) => {
          if (col < 0 || row < 0 || col >= result.width || row >= result.height) return 255;
          const neighbor = (row * result.width + col) * 4;
          return Math.max(Math.abs(intensity - luminance(neighbor)) * 4, Math.abs(original[offset + 3] - original[neighbor + 3]));
        }));
        image.data.fill(38, offset, offset + 3);
        image.data[offset + 3] = original[offset + 3] * Math.min(255, strength) / 255;
      }
    }
    context.putImageData(image, 0, 0);
  }
  return result;
}

export const collection = [
  {
    id: 'lotus', name: '莲花', detail: '层叠花瓣与莲心', palette: '孔雀绿釉底，配朱红流苏',
    swatches: ['#125853', '#ae3528'],
    redraw: '层层花瓣缩小后会挤在一起。把花瓣收成前后两组，用金线分出瓣尖，露出明亮的莲心。',
    enamels: ['胭脂粉', '杏橙金'],
    box: [248, 374, 525, 410],
    sweep: [[298, 587], [506, 438], [417, 564], [676, 508], [438, 644], [672, 601], [570, 699], [724, 686]],
  },
  {
    id: 'bird', name: '小鸟', detail: '抬起的双翼与尖喙', palette: '靛蓝釉底，配湖蓝流苏',
    swatches: ['#243856', '#176081'],
    redraw: '留下抬起的双翼和尖喙，用几束金线交代羽毛方向。给腹部填暖金，拉开飞鸟和深蓝釉面的明暗。',
    enamels: ['靛蓝金羽', '孔雀青羽'],
    box: [642, 278, 306, 267],
    sweep: [[674, 412], [911, 476], [850, 400], [797, 341], [898, 417], [890, 318], [926, 484], [811, 514]],
  },
  {
    id: 'leaf', name: '荷叶', detail: '翻卷叶缘与放射叶脉', palette: '深海蓝釉底，配松绿流苏',
    swatches: ['#154559', '#226750'],
    redraw: '保留翻卷的缺口和放射叶脉。用透亮的渐变釉代替灰褐墨色，以金线勾出叶缘，再添几滴高光露珠。',
    enamels: ['翡翠绿', '湖水蓝'],
    box: [936, 207, 372, 197],
    sweep: [[977, 336], [1155, 251], [1018, 366], [1255, 266], [1103, 347], [1261, 315]],
  },
] as const;

export type Motif = typeof collection[number];
export const assetRoot = '/assets/bookmark/';
export const painting = assetRoot + 'bird-on-lotus.webp';

export function motifPosition(motif: Motif) {
  const [left, top, width, height] = motif.box;
  return { left: left / 13.6 + '%', top: top / 10.9 + '%', width: width / 13.6 + '%', height: height / 10.9 + '%' };
}

export async function loadImage(url: string) {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

export type Enamel = 0 | 1;

export function enamelImage(motif: Motif, enamel: Enamel) {
  return assetRoot + motif.id + (enamel === 0 ? '-enamel.webp' : '-alternate.webp');
}

async function inlayImage(motif: Motif, custom: HTMLCanvasElement | null, enamel: Enamel) {
  const layer = surface(360, 360);
  if (!custom) {
    const source = await loadImage(enamelImage(motif, enamel));
    layer.getContext('2d')!.drawImage(source, 0, 0, 360, 360);
    return layer;
  }
  const ratio = 285 / Math.hypot(custom.width, custom.height);
  const width = custom.width * ratio;
  const height = custom.height * ratio;
  layer.getContext('2d')!.drawImage(custom, (360 - width) / 2, (360 - height) / 2, width, height);
  return layer;
}

export type PartId = 'paper' | 'shadow' | 'cord' | 'tassel' | 'bead' | 'handle' | 'rim' | 'disk' | 'motif';

interface Part {
  id: PartId;
  name: string;
  left: number;
  top: number;
  canvas: HTMLCanvasElement;
}

export interface LayerStyle {
  tint: string;
  scale: number;
  hidden: boolean;
}

export type Edits = Partial<Record<PartId, LayerStyle>>;
export const defaultStyle: LayerStyle = { tint: '', scale: 100, hidden: false };
export const scaleRanges: Partial<Record<PartId, [number, number]>> = { motif: [40, 110], bead: [60, 145] };

export async function loadProduct(motif: Motif, custom: HTMLCanvasElement | null, enamel: Enamel) {
  const fromSet = (name: string) => loadImage(assetRoot + motif.id + '-' + name + '.webp');
  const [paper, cord, tassel, bead, handle, rim, disk, pattern] = await Promise.all([
    loadImage(assetRoot + 'paper.webp'), fromSet('cord'), fromSet('tassel'),
    loadImage(assetRoot + 'bead.webp'), fromSet('handle'), loadImage(assetRoot + 'rim.webp'),
    fromSet(motif.id === 'leaf' ? 'ink' : 'disk'), inlayImage(motif, custom, enamel),
  ]);

  function part(id: PartId, name: string, image: HTMLImageElement | HTMLCanvasElement, left: number, top: number): Part {
    const canvas = surface(image.width, image.height);
    canvas.getContext('2d')!.drawImage(image, 0, 0);
    return { id, name, canvas, left, top };
  }

  return {
    paper: part('paper', '纸张与织物', paper, 0, 0),
    pieces: [
      part('cord', '挂绳', cord, 600, 42),
      part('tassel', '流苏', tassel, 710, 620),
      part('bead', '挂坠珠子', bead, 832, 560),
      part('handle', '书签柄', handle, 350, 400),
      part('rim', '金属边框', rim, 396, 102),
      part('disk', '釉面底盘', disk, 434, 159),
      part('motif', custom ? '自选纹样' : motif.name + '纹样', pattern, 434, 159),
    ],
  };
}

export type Product = Awaited<ReturnType<typeof loadProduct>>;

const midtones: Partial<Record<PartId, number>> = { bead: 190, tassel: 79, cord: 80, disk: 90, rim: 164, handle: 164 };

function stylePart(part: Part, style: LayerStyle = defaultStyle) {
  const { tint, scale, hidden } = style;
  if (!tint && scale === 100) return { ...part, hidden };
  const width = Math.round(part.canvas.width * scale / 100);
  const height = Math.round(part.canvas.height * scale / 100);
  const left = part.left + Math.round((part.canvas.width - width) / 2);
  const top = part.top + Math.round((part.canvas.height - height) / 2);
  const canvas = surface(width, height);
  const context = canvas.getContext('2d')!;
  context.drawImage(part.canvas, 0, 0, width, height);
  if (tint) {
    const image = context.getImageData(0, 0, width, height);
    const channels = [1, 3, 5].map(start => parseInt(tint.slice(start, start + 2), 16));
    const { data } = image;
    const midtone = midtones[part.id] ?? 132;
    for (let offset = 0; offset < data.length; offset += 4) {
      if (!data[offset + 3]) continue;
      const luma = data[offset] * .299 + data[offset + 1] * .587 + data[offset + 2] * .114;
      const highlight = Math.max(0, (luma - midtone) / (255 - midtone));
      for (let channel = 0; channel < 3; channel++) {
        data[offset + channel] = channels[channel] * Math.min(1, luma / midtone) * (1 - highlight) + 255 * highlight;
      }
    }
    context.putImageData(image, 0, 0);
  }
  return { ...part, left, top, canvas, hidden };
}

export type RenderLayer = ReturnType<typeof stylePart>;

function drawLayers(canvas: HTMLCanvasElement, layers: RenderLayer[]) {
  const context = canvas.getContext('2d')!;
  for (const layer of layers) {
    if (!layer.hidden) context.drawImage(layer.canvas, layer.left, layer.top);
  }
}

function makeShadow(pieces: RenderLayer[]) {
  const silhouette = surface(1200, 1360);
  drawLayers(silhouette, pieces);
  const canvas = surface(1200, 1360);
  const context = canvas.getContext('2d')!;
  context.shadowColor = 'rgba(48,29,11,.5)';
  context.shadowBlur = 24;
  context.shadowOffsetX = 1211;
  context.shadowOffsetY = 12;
  context.drawImage(silhouette, -1200, 0);
  context.shadowColor = 'rgba(48,29,11,.56)';
  context.shadowBlur = 5;
  context.shadowOffsetX = 1203;
  context.shadowOffsetY = 4;
  context.drawImage(silhouette, -1200, 0);
  return canvas;
}

export function composeProduct(product: Product, edits: Edits) {
  const pieces = product.pieces.map(part => stylePart(part, edits[part.id]));
  const shadow: Part = { id: 'shadow', name: '投影', canvas: makeShadow(pieces), left: 0, top: 0 };
  const layers = [stylePart(product.paper, edits.paper), stylePart(shadow, edits.shadow), ...pieces];
  const composite = surface(1200, 1360);
  drawLayers(composite, layers);
  return { composite, layers };
}

export function pickLayer(layers: RenderLayer[], x: number, y: number) {
  for (const layer of layers.slice().reverse()) {
    if (layer.hidden || layer.id === 'shadow' || layer.id === 'paper') continue;
    const dx = Math.floor(x - layer.left);
    const dy = Math.floor(y - layer.top);
    if (dx < 0 || dy < 0 || dx >= layer.canvas.width || dy >= layer.canvas.height) continue;
    if (layer.canvas.getContext('2d')!.getImageData(dx, dy, 1, 1).data[3] > 25) return layer.id;
  }
  return null;
}
