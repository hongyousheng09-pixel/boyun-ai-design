/**
 * Real browser-side visual feature extraction & similarity engine for Museum Cultural-Creative
 * Image-to-Image Search (以图搜图):
 * - 144-bin HSV color histogram (12 hue × 4 sat × 3 val) for glaze / gold / cinnabar color matching
 * - 16×16 normalized luminance layout descriptor for overall silhouette & spatial composition
 * - 16×16 Sobel edge-magnitude layout descriptor for motif / pattern density & vessel contour
 */

export interface ImageVisualSignature {
  colorHist: Float32Array;
  lumaGrid: Float32Array;
  edgeGrid: Float32Array;
}

export interface VisualMatchDetail {
  score: number; // 0..99 integer percentage
  colorScore: number;
  structureScore: number;
}

const signatureCache = new Map<string, Promise<ImageVisualSignature | null>>();

function loadCrossOriginImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`无法读取图像：${src}`));
    img.src = src;
  });
}

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d > 1e-6) {
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
    else if (max === gn) h = ((bn - rn) / d + 2) / 6;
    else h = ((rn - gn) / d + 4) / 6;
  }
  const s = max <= 1e-6 ? 0 : d / max;
  return [h, s, max];
}

function l2Normalize(vec: Float32Array): Float32Array {
  let sumSq = 0;
  for (let i = 0; i < vec.length; i++) sumSq += vec[i] * vec[i];
  const norm = Math.sqrt(sumSq);
  if (norm > 1e-9) {
    for (let i = 0; i < vec.length; i++) vec[i] /= norm;
  }
  return vec;
}

function cosineSim(a: Float32Array, b: Float32Array): number {
  let dot = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) dot += a[i] * b[i];
  return Math.max(0, Math.min(1, dot));
}

function computeSignatureFromImg(img: HTMLImageElement): ImageVisualSignature {
  const SIZE = 64;
  const cvs = document.createElement('canvas');
  cvs.width = SIZE;
  cvs.height = SIZE;
  const ctx = cvs.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.drawImage(img, 0, 0, SIZE, SIZE);
  const data = ctx.getImageData(0, 0, SIZE, SIZE).data;

  // 1. HSV color histogram (12 H × 4 S × 3 V = 144 bins), center-weighted to focus on artifact subject
  const H_BINS = 12;
  const S_BINS = 4;
  const V_BINS = 3;
  const colorHist = new Float32Array(H_BINS * S_BINS * V_BINS);
  const gray = new Float32Array(SIZE * SIZE);

  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const idx = y * SIZE + x;
      const p = idx * 4;
      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];
      gray[idx] = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

      const [h, s, v] = rgbToHsv(r, g, b);
      // Center-weighted subject focus (border background gets lower weight)
      const dx = (x - SIZE / 2) / (SIZE / 2);
      const dy = (y - SIZE / 2) / (SIZE / 2);
      const distSq = dx * dx + dy * dy;
      const weight = distSq < 0.55 ? 1.5 : distSq < 0.95 ? 1.0 : 0.45;
      // Downweight pure studio white/near-black backdrop slightly
      const bgFactor = s < 0.08 && (v > 0.92 || v < 0.08) ? 0.35 : 1.0;

      const hb = Math.min(H_BINS - 1, Math.floor(h * H_BINS));
      const sb = Math.min(S_BINS - 1, Math.floor(s * S_BINS));
      const vb = Math.min(V_BINS - 1, Math.floor(v * V_BINS));
      colorHist[(hb * S_BINS + sb) * V_BINS + vb] += weight * bgFactor;
    }
  }
  l2Normalize(colorHist);

  // 2. 16×16 spatial luminance & Sobel edge grids
  const GRID = 16;
  const CELL = SIZE / GRID;
  const lumaGrid = new Float32Array(GRID * GRID);
  const edgeGrid = new Float32Array(GRID * GRID);

  for (let gy = 0; gy < GRID; gy++) {
    for (let gx = 0; gx < GRID; gx++) {
      let lumSum = 0;
      let edgeSum = 0;
      let cnt = 0;
      for (let dy = 0; dy < CELL; dy++) {
        const y = gy * CELL + dy;
        for (let dx = 0; dx < CELL; dx++) {
          const x = gx * CELL + dx;
          lumSum += gray[y * SIZE + x];
          if (x > 0 && x < SIZE - 1 && y > 0 && y < SIZE - 1) {
            const gxVal =
              -gray[(y - 1) * SIZE + (x - 1)] +
              gray[(y - 1) * SIZE + (x + 1)] -
              2 * gray[y * SIZE + (x - 1)] +
              2 * gray[y * SIZE + (x + 1)] -
              gray[(y + 1) * SIZE + (x - 1)] +
              gray[(y + 1) * SIZE + (x + 1)];
            const gyVal =
              -gray[(y - 1) * SIZE + (x - 1)] -
              2 * gray[(y - 1) * SIZE + x] -
              gray[(y - 1) * SIZE + (x + 1)] +
              gray[(y + 1) * SIZE + (x - 1)] +
              2 * gray[(y + 1) * SIZE + x] +
              gray[(y + 1) * SIZE + (x + 1)];
            edgeSum += Math.hypot(gxVal, gyVal);
          }
          cnt++;
        }
      }
      lumaGrid[gy * GRID + gx] = lumSum / cnt;
      edgeGrid[gy * GRID + gx] = edgeSum / cnt;
    }
  }

  // Zero-mean normalize lumaGrid so brightness shifts don't hurt shape correlation
  let meanL = 0;
  for (let i = 0; i < lumaGrid.length; i++) meanL += lumaGrid[i];
  meanL /= lumaGrid.length;
  for (let i = 0; i < lumaGrid.length; i++) lumaGrid[i] -= meanL;
  l2Normalize(lumaGrid);
  l2Normalize(edgeGrid);

  return { colorHist, lumaGrid, edgeGrid };
}

export function extractVisualSignature(src: string): Promise<ImageVisualSignature | null> {
  if (!src) return Promise.resolve(null);
  // Don't cache transient blob URLs forever if memory matters, though reusing within session is fast
  const existing = signatureCache.get(src);
  if (existing) return existing;

  const task = loadCrossOriginImage(src)
    .then((img) => computeSignatureFromImg(img))
    .catch(() => null);

  if (!src.startsWith('blob:')) {
    signatureCache.set(src, task);
  }
  return task;
}

export function compareVisualSignatures(
  query: ImageVisualSignature,
  candidate: ImageVisualSignature
): VisualMatchDetail {
  const colorCos = cosineSim(query.colorHist, candidate.colorHist);
  const edgeCos = cosineSim(query.edgeGrid, candidate.edgeGrid);
  // Zero-mean luma correlation is in [-1, 1]; map to [0, 1]
  let lumaDot = 0;
  for (let i = 0; i < query.lumaGrid.length; i++) {
    lumaDot += query.lumaGrid[i] * candidate.lumaGrid[i];
  }
  const lumaSim = Math.max(0, Math.min(1, (lumaDot + 1) / 2));

  const structureSim = edgeCos * 0.65 + lumaSim * 0.35;
  const rawCombined = colorCos * 0.52 + structureSim * 0.48;
  const pct = Math.max(12, Math.min(99, Math.round(rawCombined * 100)));

  return {
    score: pct,
    colorScore: Math.round(colorCos * 100),
    structureScore: Math.round(structureSim * 100),
  };
}

export async function rankItemsByVisualSimilarity<T extends { id: string; image: string }>(
  queryImageSrc: string,
  items: T[]
): Promise<Record<string, VisualMatchDetail>> {
  const querySig = await extractVisualSignature(queryImageSrc);
  if (!querySig) return {};
  const results: Record<string, VisualMatchDetail> = {};
  await Promise.all(
    items.map(async (item) => {
      const sig = await extractVisualSignature(item.image);
      if (sig) {
        results[item.id] = compareVisualSignatures(querySig, sig);
      }
    })
  );
  return results;
}
