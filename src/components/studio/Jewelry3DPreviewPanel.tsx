import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';
import {
  Box,
  Download,
  RotateCw,
  Pause,
  Grid3X3,
  RefreshCw,
  Camera,
  FolderOpen,
  Sparkles,
  Image as ImageIcon,
  Loader2,
} from 'lucide-react';
import type { DesignTask } from '../../types';
import { api } from '../../api';

interface Jewelry3DPreviewPanelProps {
  task: DesignTask;
  onNotify: (msg: string) => void;
}

type ReconMode = 'lathe' | 'relief' | 'box';

interface SurfaceFinishPreset {
  id: string;
  name: string;
  sub: string;
  swatch: string;
  tintHex: number;
  useTexture: boolean;
  metalness: number;
  roughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  bumpScale: number;
  accentColor: number;
}

const SURFACE_FINISHES: SurfaceFinishPreset[] = [
  {
    id: 'porcelain_glaze',
    name: '原图本色 · 高光瓷釉',
    sub: '保留实图纹样与青花/彩釉光泽',
    swatch: '#DCE7EE',
    tintHex: 0xffffff,
    useTexture: true,
    metalness: 0.05,
    roughness: 0.14,
    clearcoat: 0.96,
    clearcoatRoughness: 0.07,
    bumpScale: 0.018,
    accentColor: 0xc8a253,
  },
  {
    id: 'satin_jade',
    name: '原图本色 · 温润玉石',
    sub: '柔光漫反射 · 玉质/宣纸质感',
    swatch: '#DDD8C8',
    tintHex: 0xfbf9f3,
    useTexture: true,
    metalness: 0.03,
    roughness: 0.34,
    clearcoat: 0.45,
    clearcoatRoughness: 0.24,
    bumpScale: 0.03,
    accentColor: 0xb99148,
  },
  {
    id: 'gilt_metal',
    name: '原图本色 · 鎏金金属',
    sub: '金属高光与浮雕立体反光',
    swatch: '#D0A955',
    tintHex: 0xf6e6c2,
    useTexture: true,
    metalness: 0.68,
    roughness: 0.26,
    clearcoat: 0.4,
    clearcoatRoughness: 0.18,
    bumpScale: 0.045,
    accentColor: 0xd0a955,
  },
  {
    id: 'clay_white',
    name: '素白白模 · 核验器型',
    sub: '剥离贴图专查三维轮廓与曲率',
    swatch: '#EAEAEA',
    tintHex: 0xe6e4de,
    useTexture: false,
    metalness: 0.04,
    roughness: 0.46,
    clearcoat: 0.12,
    clearcoatRoughness: 0.35,
    bumpScale: 0.04,
    accentColor: 0xc29b4f,
  },
];

const RECON_MODES: { id: ReconMode; label: string; sub: string }[] = [
  { id: 'lathe', label: '旋转器物重建', sub: '提取实图轮廓生成 360° 瓶/壶/杯/摆件' },
  { id: 'relief', label: '立体浮雕成型', sub: '实图高度场浮雕 · 适合冰箱贴/饰品/书签/镇纸' },
  { id: 'box', label: '包装礼盒结构', sub: '带当前项目画面贴图的可开合 3D 礼盒' },
];

function detectInitialMode(task: DesignTask, sourceTag?: string): ReconMode {
  if (sourceTag && /包装|礼盒/.test(sourceTag)) return 'box';
  const txt = `${task.title} ${task.category} ${task.artifactName}`;
  if (/瓶|壶|杯|碗|尊|罐|樽|盘|茶具|陶瓷|瓷|摆件/.test(txt)) return 'lathe';
  if (/天地盖|礼盒包装/.test(txt) && !/茶具|镇纸|书签|瓶|摆件/.test(txt)) return 'box';
  return 'relief';
}

interface ExtractedImageData {
  profile: { r: number; y: number }[];
  aspectWOverH: number;
  wrapTexture: THREE.CanvasTexture;
  frontTexture: THREE.CanvasTexture;
  bumpTexture: THREE.CanvasTexture;
  alphaMask: Uint8Array;
  heightGrid: Float32Array;
  gridSize: number;
  dominantHex: number;
  hasDarkFoot: boolean;
}

function loadImageCrossOrigin(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (e) => reject(e);
    img.src = src;
  });
}

function colorDist(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number): number {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11);
}

/**
 * Analyzes the CURRENT project's actual image pixels:
 * 1) Strips any outer white/uniform picture mat/frame
 * 2) Detects the true studio backdrop color from inner side margins
 * 3) Traces the real object's left/right contour row-by-row for LatheGeometry
 * 4) Builds seamless 360° wrap texture + front texture + heightfield bump map
 */
async function analyzeProjectImageFor3D(imageUrl: string): Promise<ExtractedImageData> {
  const img = await loadImageCrossOrigin(imageUrl);
  const maxDim = 320;
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const w = Math.max(32, Math.round((img.naturalWidth || 256) * scale));
  const h = Math.max(32, Math.round((img.naturalHeight || 256) * scale));

  const workCvs = document.createElement('canvas');
  workCvs.width = w;
  workCvs.height = h;
  const wctx = workCvs.getContext('2d', { willReadFrequently: true })!;
  wctx.drawImage(img, 0, 0, w, h);
  const imgData = wctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  const px = (x: number, y: number): [number, number, number, number] => {
    const idx = (Math.max(0, Math.min(h - 1, y)) * w + Math.max(0, Math.min(w - 1, x))) * 4;
    return [d[idx], d[idx + 1], d[idx + 2], d[idx + 3]];
  };

  // 1) Strip uniform outer photo frame / white border if present (up to 18% per side)
  const [cR, cG, cB, cA] = px(2, 2);
  const isUniformOuter = (x: number, y: number) => {
    const [r, g, b, a] = px(x, y);
    if (cA < 30) return a < 30;
    return colorDist(r, g, b, cR, cG, cB) < 16;
  };

  const maxTrimX = Math.floor(w * 0.18);
  const maxTrimY = Math.floor(h * 0.18);
  let ix0 = 0;
  let ix1 = w - 1;
  let iy0 = 0;
  let iy1 = h - 1;

  while (ix0 < maxTrimX) {
    let same = 0;
    for (let y = maxTrimY; y < h - maxTrimY; y += 2) if (isUniformOuter(ix0, y)) same++;
    const total = Math.max(1, Math.ceil((h - 2 * maxTrimY) / 2));
    if (same / total > 0.92) ix0++;
    else break;
  }
  while (ix1 > w - 1 - maxTrimX) {
    let same = 0;
    for (let y = maxTrimY; y < h - maxTrimY; y += 2) if (isUniformOuter(ix1, y)) same++;
    const total = Math.max(1, Math.ceil((h - 2 * maxTrimY) / 2));
    if (same / total > 0.92) ix1--;
    else break;
  }
  while (iy0 < maxTrimY) {
    let same = 0;
    for (let x = ix0; x <= ix1; x += 2) if (isUniformOuter(x, iy0)) same++;
    const total = Math.max(1, Math.ceil((ix1 - ix0 + 1) / 2));
    if (same / total > 0.92) iy0++;
    else break;
  }
  while (iy1 > h - 1 - maxTrimY) {
    let same = 0;
    for (let x = ix0; x <= ix1; x += 2) if (isUniformOuter(x, iy1)) same++;
    const total = Math.max(1, Math.ceil((ix1 - ix0 + 1) / 2));
    if (same / total > 0.92) iy1--;
    else break;
  }

  // Step 4px past thin inner frame lines if any
  if (ix0 > 4) ix0 = Math.min(ix0 + 3, Math.floor(w * 0.22));
  if (ix1 < w - 5) ix1 = Math.max(ix1 - 3, Math.floor(w * 0.78));
  if (iy0 > 4) iy0 = Math.min(iy0 + 3, Math.floor(h * 0.22));
  if (iy1 < h - 5) iy1 = Math.max(iy1 - 3, Math.floor(h * 0.78));

  const innerW = Math.max(20, ix1 - ix0 + 1);
  const innerH = Math.max(20, iy1 - iy0 + 1);

  // 2) Sample inner studio backdrop along left & right vertical margins
  const bgSamplesR: number[] = [];
  const bgSamplesG: number[] = [];
  const bgSamplesB: number[] = [];
  let transparentBgCount = 0;
  let totalMarginSamples = 0;

  for (let y = iy0 + Math.floor(innerH * 0.08); y <= iy1 - Math.floor(innerH * 0.15); y += 2) {
    for (const x of [ix0 + 2, ix0 + 5, ix1 - 5, ix1 - 2]) {
      const [r, g, b, a] = px(x, y);
      totalMarginSamples++;
      if (a < 40) {
        transparentBgCount++;
      } else {
        bgSamplesR.push(r);
        bgSamplesG.push(g);
        bgSamplesB.push(b);
      }
    }
  }

  const useAlphaBg = transparentBgCount > totalMarginSamples * 0.4;
  const median = (arr: number[]) => {
    if (!arr.length) return 245;
    const s = [...arr].sort((a, b) => a - b);
    return s[Math.floor(s.length / 2)];
  };
  const bgR = median(bgSamplesR);
  const bgG = median(bgSamplesG);
  const bgB = median(bgSamplesB);

  let bgSpreadSum = 0;
  for (let i = 0; i < bgSamplesR.length; i++) {
    bgSpreadSum += colorDist(bgSamplesR[i], bgSamplesG[i], bgSamplesB[i], bgR, bgG, bgB);
  }
  const bgStd = bgSamplesR.length ? bgSpreadSum / bgSamplesR.length : 8;
  const fgThresh = Math.max(22, Math.min(58, bgStd * 2.5 + 14));

  const isBgPixel = (x: number, y: number, rowBgR: number, rowBgG: number, rowBgB: number) => {
    const [r, g, b, a] = px(x, y);
    if (useAlphaBg) return a < 60;
    const dGlobal = colorDist(r, g, b, bgR, bgG, bgB);
    const dRow = colorDist(r, g, b, rowBgR, rowBgG, rowBgB);
    return Math.min(dGlobal, dRow) < fgThresh;
  };

  // 3) Row-by-row inward contour scan (handles table/backdrop gradient smoothly!)
  const rawLeft: number[] = new Array(innerH).fill(-1);
  const rawRight: number[] = new Array(innerH).fill(-1);
  let topRow = -1;
  let botRow = -1;

  for (let ry = 0; ry < innerH; ry++) {
    const y = iy0 + ry;
    const [lR, lG, lB] = px(ix0 + 2, y);
    const [rR, rG, rB] = px(ix1 - 2, y);
    let lx = ix0;
    while (lx < ix1 && isBgPixel(lx, y, lR, lG, lB)) lx++;
    let rx = ix1;
    while (rx > lx && isBgPixel(rx, y, rR, rG, rB)) rx--;

    const span = rx - lx;
    if (span >= innerW * 0.09 && span <= innerW * 0.96) {
      rawLeft[ry] = lx;
      rawRight[ry] = rx;
      if (topRow === -1) topRow = ry;
      botRow = ry;
    }
  }

  // Fallback gracefully if photo fills almost full frame
  if (topRow === -1 || botRow - topRow < innerH * 0.25) {
    topRow = Math.floor(innerH * 0.08);
    botRow = Math.floor(innerH * 0.92);
    for (let ry = topRow; ry <= botRow; ry++) {
      const t = (ry - topRow) / Math.max(1, botRow - topRow);
      // Graceful classic ceramic vessel silhouette fallback
      const hw = innerW * (0.24 + 0.14 * Math.sin(t * Math.PI));
      rawLeft[ry] = Math.round(ix0 + innerW * 0.5 - hw);
      rawRight[ry] = Math.round(ix0 + innerW * 0.5 + hw);
    }
  }

  // Fill any single-row gaps and smooth half-widths
  const objH = Math.max(16, botRow - topRow + 1);
  const radiiRaw: number[] = [];
  let minLeftX = ix1;
  let maxRightX = ix0;

  for (let i = 0; i < objH; i++) {
    const ry = topRow + i;
    if (rawLeft[ry] !== -1 && rawRight[ry] !== -1) {
      minLeftX = Math.min(minLeftX, rawLeft[ry]);
      maxRightX = Math.max(maxRightX, rawRight[ry]);
      radiiRaw.push((rawRight[ry] - rawLeft[ry]) * 0.5);
    } else {
      radiiRaw.push(radiiRaw.length ? radiiRaw[radiiRaw.length - 1] : innerW * 0.22);
    }
  }

  // Smooth with 7-tap Gaussian kernel (preserves mouth lip & shoulder while eliminating jagged pixel noise)
  const kernel = [0.05, 0.11, 0.2, 0.28, 0.2, 0.11, 0.05];
  const radiiSmooth = radiiRaw.map((_, idx) => {
    let sum = 0;
    let wsum = 0;
    for (let k = -3; k <= 3; k++) {
      const j = Math.max(0, Math.min(radiiRaw.length - 1, idx + k));
      sum += radiiRaw[j] * kernel[k + 3];
      wsum += kernel[k + 3];
    }
    return sum / wsum;
  });

  const objW = Math.max(16, maxRightX - minLeftX + 1);
  const aspectWOverH = Math.max(0.32, Math.min(1.65, objW / objH));
  const worldHeight = 2.28;
  const maxWorldRadius = Math.max(0.36, Math.min(1.18, (worldHeight * aspectWOverH) * 0.5));
  const maxPixR = Math.max(1, ...radiiSmooth);

  // Sample 56 clean profile points from bottom (y = -worldHeight/2) to top (y = +worldHeight/2)
  const samples = 56;
  const profile: { r: number; y: number }[] = [];
  for (let s = 0; s <= samples; s++) {
    const fracFromBottom = s / samples; // 0 = bottom, 1 = top
    const idx = Math.round((1 - fracFromBottom) * (radiiSmooth.length - 1));
    const r = Math.max(0.08, (radiiSmooth[idx] / maxPixR) * maxWorldRadius);
    const y = -worldHeight / 2 + fracFromBottom * worldHeight;
    profile.push({ r, y });
  }

  // Check if bottom 10% is a dark wooden stand
  let bottomLum = 0;
  let bottomCnt = 0;
  for (let ry = Math.max(topRow, botRow - Math.floor(objH * 0.08)); ry <= botRow; ry++) {
    const cx = Math.round((minLeftX + maxRightX) / 2);
    const [r, g, b] = px(cx, iy0 + ry);
    bottomLum += 0.3 * r + 0.59 * g + 0.11 * b;
    bottomCnt++;
  }
  const hasDarkFoot = bottomCnt > 0 && bottomLum / bottomCnt < 82;

  // 4) Build high-res cropped object textures directly from the full-resolution source image!
  const srcX = (minLeftX / w) * img.naturalWidth;
  const srcY = ((iy0 + topRow) / h) * img.naturalHeight;
  const srcW = Math.max(16, (objW / w) * img.naturalWidth);
  const srcH = Math.max(16, (objH / h) * img.naturalHeight);

  // Seamless 360° cylindrical wrap canvas: [front | horizontally-mirrored back]
  const wrapCvs = document.createElement('canvas');
  wrapCvs.width = 1024;
  wrapCvs.height = 1024;
  const wrCtx = wrapCvs.getContext('2d')!;
  wrCtx.drawImage(img, srcX, srcY, srcW, srcH, 0, 0, 512, 1024);
  wrCtx.save();
  wrCtx.translate(1024, 0);
  wrCtx.scale(-1, 1);
  wrCtx.drawImage(img, srcX, srcY, srcW, srcH, 0, 0, 512, 1024);
  wrCtx.restore();

  const wrapTexture = new THREE.CanvasTexture(wrapCvs);
  wrapTexture.colorSpace = THREE.SRGBColorSpace;
  wrapTexture.wrapS = THREE.RepeatWrapping;
  wrapTexture.wrapT = THREE.ClampToEdgeWrapping;
  wrapTexture.anisotropy = 8;

  // Front cropped texture for Relief & Gift Box
  const frontCvs = document.createElement('canvas');
  frontCvs.width = 1024;
  frontCvs.height = 1024;
  const frCtx = frontCvs.getContext('2d')!;
  frCtx.drawImage(img, srcX, srcY, srcW, srcH, 0, 0, 1024, 1024);
  const frontTexture = new THREE.CanvasTexture(frontCvs);
  frontTexture.colorSpace = THREE.SRGBColorSpace;
  frontTexture.anisotropy = 8;

  // Luminance-based micro-relief bump map
  const bumpCvs = document.createElement('canvas');
  bumpCvs.width = 512;
  bumpCvs.height = 512;
  const bCtx = bumpCvs.getContext('2d', { willReadFrequently: true })!;
  bCtx.drawImage(wrapCvs, 0, 0, 512, 512);
  const bd = bCtx.getImageData(0, 0, 512, 512);
  for (let i = 0; i < bd.data.length; i += 4) {
    const lum = Math.round(bd.data[i] * 0.299 + bd.data[i + 1] * 0.587 + bd.data[i + 2] * 0.114);
    bd.data[i] = lum;
    bd.data[i + 1] = lum;
    bd.data[i + 2] = lum;
    bd.data[i + 3] = 255;
  }
  bCtx.putImageData(bd, 0, 0);
  const bumpTexture = new THREE.CanvasTexture(bumpCvs);
  bumpTexture.wrapS = THREE.RepeatWrapping;

  // 5) Build 72x72 heightfield & alpha silhouette grid for Relief mode
  const gridSize = 72;
  const gridCvs = document.createElement('canvas');
  gridCvs.width = gridSize;
  gridCvs.height = gridSize;
  const gCtx = gridCvs.getContext('2d', { willReadFrequently: true })!;
  gCtx.drawImage(img, srcX, srcY, srcW, srcH, 0, 0, gridSize, gridSize);
  const gd = gCtx.getImageData(0, 0, gridSize, gridSize).data;

  const alphaMask = new Uint8Array(gridSize * gridSize);
  const heightGrid = new Float32Array(gridSize * gridSize);
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let fgCnt = 0;

  for (let gy = 0; gy < gridSize; gy++) {
    const origRy = Math.min(innerH - 1, Math.max(0, topRow + Math.round((gy / (gridSize - 1)) * (objH - 1))));
    const rowL = rawLeft[origRy] !== -1 ? rawLeft[origRy] : minLeftX;
    const rowR = rawRight[origRy] !== -1 ? rawRight[origRy] : maxRightX;
    const normL = (rowL - minLeftX) / objW;
    const normR = (rowR - minLeftX) / objW;

    for (let gx = 0; gx < gridSize; gx++) {
      const idx = gy * gridSize + gx;
      const p = idx * 4;
      const r = gd[p];
      const g = gd[p + 1];
      const b = gd[p + 2];
      const a = gd[p + 3];
      const u = gx / (gridSize - 1);
      const insideContour = u >= normL - 0.02 && u <= normR + 0.02 && a > 40;
      alphaMask[idx] = insideContour ? 255 : 0;

      // Soft pillow edge falloff + luminance detail
      const edgeDist = Math.min(Math.max(0, u - normL), Math.max(0, normR - u));
      const v = gy / (gridSize - 1);
      const vEdge = Math.min(v, 1 - v);
      const pillow = Math.min(1, Math.sqrt(Math.min(edgeDist * 5.5, 1) * Math.min(vEdge * 6.5, 1)));
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      heightGrid[idx] = insideContour ? 0.35 * pillow + 0.65 * pillow * (0.45 + 0.55 * (1 - Math.abs(lum - 0.55))) : 0;

      if (insideContour) {
        sumR += r;
        sumG += g;
        sumB += b;
        fgCnt++;
      }
    }
  }

  const domR = fgCnt ? Math.round(sumR / fgCnt) : 45;
  const domG = fgCnt ? Math.round(sumG / fgCnt) : 78;
  const domB = fgCnt ? Math.round(sumB / fgCnt) : 112;
  const dominantHex = (domR << 16) | (domG << 8) | domB;

  return {
    profile,
    aspectWOverH,
    wrapTexture,
    frontTexture,
    bumpTexture,
    alphaMask,
    heightGrid,
    gridSize,
    dominantHex,
    hasDarkFoot,
  };
}

function buildProject3DModel(
  mode: ReconMode,
  extracted: ExtractedImageData,
  finish: SurfaceFinishPreset,
  wireframe: boolean,
  paletteHex?: string
): { root: THREE.Group; lidGroup: THREE.Group | null; vertices: number; triangles: number } {
  const root = new THREE.Group();
  let lidGroup: THREE.Group | null = null;

  const goldMat = new THREE.MeshPhysicalMaterial({
    color: finish.accentColor,
    metalness: 0.9,
    roughness: 0.25,
    clearcoat: 0.3,
    wireframe,
  });

  if (mode === 'lathe') {
    const pts: THREE.Vector2[] = [];
    // Closed bottom center
    pts.push(new THREE.Vector2(0.001, extracted.profile[0].y));
    for (const p of extracted.profile) {
      pts.push(new THREE.Vector2(p.r, p.y));
    }
    // Crisp ceramic rim lip & inner hollow throat so top view looks real
    const topP = extracted.profile[extracted.profile.length - 1];
    const rimThick = Math.max(0.035, topP.r * 0.12);
    pts.push(new THREE.Vector2(Math.max(0.04, topP.r - rimThick * 0.4), topP.y + 0.015));
    pts.push(new THREE.Vector2(Math.max(0.02, topP.r - rimThick), topP.y - 0.01));
    pts.push(new THREE.Vector2(Math.max(0.01, topP.r - rimThick * 1.15), topP.y - 0.24));
    pts.push(new THREE.Vector2(0.001, topP.y - 0.26));

    const latheGeo = new THREE.LatheGeometry(pts, 76);
    latheGeo.computeVertexNormals();

    const vesselMat = new THREE.MeshPhysicalMaterial({
      color: finish.tintHex,
      map: finish.useTexture ? extracted.wrapTexture : null,
      bumpMap: extracted.bumpTexture,
      bumpScale: finish.bumpScale,
      metalness: finish.metalness,
      roughness: finish.roughness,
      clearcoat: finish.clearcoat,
      clearcoatRoughness: finish.clearcoatRoughness,
      wireframe,
    });

    const vesselMesh = new THREE.Mesh(latheGeo, vesselMat);
    vesselMesh.castShadow = true;
    vesselMesh.receiveShadow = true;
    root.add(vesselMesh);

    // Subtle dark rosewood display plinth underneath if dark foot detected or tall vessel
    if (extracted.hasDarkFoot || extracted.aspectWOverH < 0.85) {
      const footR = Math.max(0.28, extracted.profile[0].r * 1.04);
      const standMat = new THREE.MeshPhysicalMaterial({
        color: 0x3b2416,
        roughness: 0.42,
        metalness: 0.08,
        clearcoat: 0.35,
        wireframe,
      });
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(footR, footR * 1.06, 0.14, 64), standMat);
      stand.position.y = extracted.profile[0].y - 0.065;
      stand.castShadow = true;
      stand.receiveShadow = true;
      root.add(stand);
    }
  } else if (mode === 'relief') {
    const seg = extracted.gridSize - 1;
    const hWorld = 2.05;
    const wWorld = Math.max(0.9, Math.min(2.4, hWorld * extracted.aspectWOverH));
    const reliefDepth = 0.26;

    // Front displaced relief mesh
    const frontGeo = new THREE.PlaneGeometry(wWorld, hWorld, seg, seg);
    const pos = frontGeo.attributes.position;
    for (let gy = 0; gy < extracted.gridSize; gy++) {
      for (let gx = 0; gx < extracted.gridSize; gx++) {
        const idx = gy * extracted.gridSize + gx;
        const hVal = extracted.heightGrid[idx];
        pos.setZ(idx, 0.06 + hVal * reliefDepth);
      }
    }
    frontGeo.computeVertexNormals();

    const reliefMat = new THREE.MeshPhysicalMaterial({
      color: finish.tintHex,
      map: finish.useTexture ? extracted.frontTexture : null,
      bumpMap: extracted.bumpTexture,
      bumpScale: finish.bumpScale * 1.25,
      metalness: finish.metalness,
      roughness: finish.roughness,
      clearcoat: finish.clearcoat,
      clearcoatRoughness: finish.clearcoatRoughness,
      wireframe,
    });

    const frontMesh = new THREE.Mesh(frontGeo, reliefMat);
    frontMesh.castShadow = true;
    frontMesh.receiveShadow = true;
    root.add(frontMesh);

    // Solid metallic/ceramic backing slab + beveled frame
    const backSlab = new THREE.Mesh(
      new THREE.BoxGeometry(wWorld + 0.08, hWorld + 0.08, 0.14),
      goldMat
    );
    backSlab.position.z = -0.01;
    backSlab.castShadow = true;
    backSlab.receiveShadow = true;
    root.add(backSlab);

    // Subtle dark brushed back pad
    const backPad = new THREE.Mesh(
      new THREE.BoxGeometry(wWorld - 0.06, hWorld - 0.06, 0.03),
      new THREE.MeshStandardMaterial({ color: 0x26292b, roughness: 0.72, metalness: 0.25, wireframe })
    );
    backPad.position.z = -0.085;
    root.add(backPad);
  } else {
    // 3) Interactive Lift-Off Gift Box wrapped directly with CURRENT project artwork & color!
    const baseColorNum = paletteHex
      ? parseInt(paletteHex.replace('#', ''), 16) || extracted.dominantHex
      : extracted.dominantHex;
    const boxColor = new THREE.Color(baseColorNum).multiplyScalar(0.72);
    const boxOuterMat = new THREE.MeshPhysicalMaterial({
      color: finish.useTexture ? boxColor : 0xdad8d2,
      metalness: 0.08,
      roughness: 0.56,
      clearcoat: 0.14,
      wireframe,
    });
    const silkMat = new THREE.MeshPhysicalMaterial({
      color: 0xf4eee2,
      metalness: 0.02,
      roughness: 0.58,
      sheen: 0.85,
      sheenColor: new THREE.Color(0xfff7e8),
      wireframe,
    });

    const baseFloor = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.14, 2.2), boxOuterMat);
    baseFloor.position.y = -0.44;
    baseFloor.castShadow = true;
    baseFloor.receiveShadow = true;
    root.add(baseFloor);

    const wallX = new THREE.BoxGeometry(2.2, 0.72, 0.1);
    const wallZ = new THREE.BoxGeometry(0.1, 0.72, 2.0);
    for (const sz of [-1.05, 1.05]) {
      const m = new THREE.Mesh(wallX, boxOuterMat);
      m.position.set(0, -0.08, sz);
      m.castShadow = true;
      root.add(m);
    }
    for (const sx of [-1.05, 1.05]) {
      const m = new THREE.Mesh(wallZ, boxOuterMat);
      m.position.set(sx, -0.08, 0);
      m.castShadow = true;
      root.add(m);
    }

    const silkTray = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.42, 1.98), silkMat);
    silkTray.position.y = -0.16;
    silkTray.receiveShadow = true;
    root.add(silkTray);

    // Inner display card showing the current project's real product nestled in tray
    const innerArtworkMat = new THREE.MeshPhysicalMaterial({
      color: finish.tintHex,
      map: finish.useTexture ? extracted.frontTexture : null,
      roughness: 0.25,
      clearcoat: 0.7,
      wireframe,
    });
    const innerPiece = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.12, 1.18), innerArtworkMat);
    innerPiece.position.y = 0.08;
    innerPiece.castShadow = true;
    root.add(innerPiece);

    lidGroup = new THREE.Group();
    const lidTop = new THREE.Mesh(new THREE.BoxGeometry(2.32, 0.1, 2.32), boxOuterMat);
    lidTop.position.y = 0.44;
    lidTop.castShadow = true;
    lidGroup.add(lidTop);

    const lidFace = new THREE.Mesh(
      new THREE.PlaneGeometry(2.04, 2.04),
      new THREE.MeshPhysicalMaterial({
        color: finish.tintHex,
        map: finish.useTexture ? extracted.frontTexture : null,
        roughness: 0.36,
        metalness: 0.1,
        clearcoat: 0.28,
        wireframe,
      })
    );
    lidFace.rotation.x = -Math.PI / 2;
    lidFace.position.y = 0.495;
    lidGroup.add(lidFace);

    const lidRim = new THREE.Mesh(new THREE.BoxGeometry(2.34, 0.032, 2.34), goldMat);
    lidRim.position.y = 0.06;
    lidGroup.add(lidRim);

    const lwX = new THREE.BoxGeometry(2.32, 0.42, 0.08);
    const lwZ = new THREE.BoxGeometry(0.08, 0.42, 2.16);
    for (const sz of [-1.12, 1.12]) {
      const m = new THREE.Mesh(lwX, boxOuterMat);
      m.position.set(0, 0.24, sz);
      m.castShadow = true;
      lidGroup.add(m);
    }
    for (const sx of [-1.12, 1.12]) {
      const m = new THREE.Mesh(lwZ, boxOuterMat);
      m.position.set(sx, 0.24, 0);
      m.castShadow = true;
      lidGroup.add(m);
    }

    root.add(lidGroup);
  }

  let vertices = 0;
  let triangles = 0;
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const geo = (obj as THREE.Mesh).geometry;
      if (geo.attributes.position) vertices += geo.attributes.position.count;
      if (geo.index) triangles += Math.round(geo.index.count / 3);
      else if (geo.attributes.position) triangles += Math.round(geo.attributes.position.count / 3);
    }
  });

  return { root, lidGroup, vertices, triangles };
}

export const Jewelry3DPreviewPanel: React.FC<Jewelry3DPreviewPanelProps> = ({ task, onNotify }) => {
  // Strictly list ONLY images belonging to the CURRENT project!
  const projectImages = useMemo(() => {
    const list: { id: string; label: string; tag: string; url: string }[] = [];
    const seen = new Set<string>();
    const add = (id: string, label: string, tag: string, url?: string) => {
      if (!url || seen.has(url)) return;
      seen.add(url);
      list.push({ id, label, tag, url });
    };
    const master = task.concepts?.find((c) => c.isMaster) || task.concepts?.[0];
    if (master?.image) add('master', master.title || '主方案', '主方案', master.image);
    if (task.artifactImage) add('artifact', task.artifactName || '文物原图', '原图', task.artifactImage);
    (task.concepts || []).forEach((c, idx) => {
      if (c.image) add(`c-${c.id}-${idx}`, c.title || `方案 #${idx + 1}`, c.styleTag || '方案', c.image);
    });
    if (task.packagingImage) add('pkg', '包装礼盒方案', '包装', task.packagingImage);
    return list;
  }, [task]);

  const [selectedSourceId, setSelectedSourceId] = useState<string>(projectImages[0]?.id || 'artifact');
  const activeSource =
    projectImages.find((p) => p.id === selectedSourceId) || projectImages[0] || {
      id: 'fallback',
      label: task.title,
      tag: '主图',
      url: task.artifactImage,
    };

  const [mode, setMode] = useState<ReconMode>(() => detectInitialMode(task, activeSource.tag));
  const [finishId, setFinishId] = useState<string>(SURFACE_FINISHES[0].id);
  const [wireframe, setWireframe] = useState(false);
  const [autoRotate, setAutoRotate] = useState(true);
  const [boxOpen, setBoxOpen] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [analyzing, setAnalyzing] = useState(false);
  const [extractedData, setExtractedData] = useState<ExtractedImageData | null>(null);
  const [meshStats, setMeshStats] = useState<{ vertices: number; triangles: number }>({
    vertices: 0,
    triangles: 0,
  });
  const [modelPrompt, setModelPrompt] = useState(
    `基于当前项目「${task.title}」实图轮廓重建高精度 3D 模型，材质：${task.materials.join('、') || '精选工艺材质'}`
  );
  const [rebuildNonce, setRebuildNonce] = useState(0);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const modelRootRef = useRef<THREE.Group | null>(null);
  const lidGroupRef = useRef<THREE.Group | null>(null);
  const rotRef = useRef({ rx: 0.22, ry: 0.4 });
  const dragRef = useRef({ active: false, x: 0, y: 0 });
  const autoRotateRef = useRef(autoRotate);
  const zoomRef = useRef(zoom);
  const boxOpenRef = useRef(boxOpen);

  autoRotateRef.current = autoRotate;
  zoomRef.current = zoom;
  boxOpenRef.current = boxOpen;

  // Reset source & mode when switching projects
  useEffect(() => {
    const first = projectImages[0];
    if (first) {
      setSelectedSourceId(first.id);
      setMode(detectInitialMode(task, first.tag));
    }
    setModelPrompt(
      `基于当前项目「${task.title}」实图轮廓重建高精度 3D 模型，材质：${task.materials.join('、') || '精选工艺材质'}`
    );
  }, [task.id]);

  // Extract real 3D silhouette & textures from the selected CURRENT project image
  useEffect(() => {
    if (!activeSource?.url) return;
    let cancelled = false;
    setAnalyzing(true);
    analyzeProjectImageFor3D(activeSource.url)
      .then((res) => {
        if (cancelled) {
          res.wrapTexture.dispose();
          res.frontTexture.dispose();
          res.bumpTexture.dispose();
          return;
        }
        setExtractedData((prev) => {
          if (prev) {
            prev.wrapTexture.dispose();
            prev.frontTexture.dispose();
            prev.bumpTexture.dispose();
          }
          return res;
        });
      })
      .catch(() => {
        if (!cancelled) onNotify('读取当前图稿像素失败，请切换项目内另一张参考图重试');
      })
      .finally(() => {
        if (!cancelled) setAnalyzing(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeSource?.url, rebuildNonce]);

  const activeFinish = SURFACE_FINISHES.find((f) => f.id === finishId) ?? SURFACE_FINISHES[0];

  // Mount Three.js WebGL PBR Scene once per container
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x161a1a);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      36,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      100
    );
    camera.position.set(0, 1.25, 5.1);
    camera.lookAt(0, 0, 0);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    pmrem.dispose();

    const keyLight = new THREE.DirectionalLight(0xfff7ea, 2.1);
    keyLight.position.set(3.8, 5.6, 4.4);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0008;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xbbe8e2, 1.1);
    rimLight.position.set(-4.2, 3.0, -3.5);
    scene.add(rimLight);

    const fillLight = new THREE.HemisphereLight(0xf6f1e6, 0x1e2524, 0.8);
    scene.add(fillLight);

    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(2.25, 2.45, 0.14, 72),
      new THREE.MeshPhysicalMaterial({
        color: 0x1f2524,
        metalness: 0.18,
        roughness: 0.42,
        clearcoat: 0.35,
      })
    );
    pedestal.position.y = -1.28;
    pedestal.receiveShadow = true;
    scene.add(pedestal);

    const turntableRing = new THREE.Mesh(
      new THREE.RingGeometry(2.05, 2.08, 96),
      new THREE.MeshBasicMaterial({
        color: 0xc8a253,
        transparent: true,
        opacity: 0.32,
        side: THREE.DoubleSide,
      })
    );
    turntableRing.rotation.x = -Math.PI / 2;
    turntableRing.position.y = -1.205;
    scene.add(turntableRing);

    const ro = new ResizeObserver(() => {
      if (!container || !rendererRef.current || !cameraRef.current) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      cameraRef.current.aspect = w / h;
      cameraRef.current.updateProjectionMatrix();
      rendererRef.current.setSize(w, h);
    });
    ro.observe(container);

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      if (autoRotateRef.current && !dragRef.current.active) {
        rotRef.current.ry += 0.0075;
      }
      if (modelRootRef.current) {
        modelRootRef.current.rotation.x += (rotRef.current.rx - modelRootRef.current.rotation.x) * 0.16;
        modelRootRef.current.rotation.y += (rotRef.current.ry - modelRootRef.current.rotation.y) * 0.16;
      }
      if (lidGroupRef.current) {
        const targetY = boxOpenRef.current ? 0.62 : 0;
        const targetZ = boxOpenRef.current ? -0.58 : 0;
        const targetRotX = boxOpenRef.current ? -0.42 : 0;
        lidGroupRef.current.position.y += (targetY - lidGroupRef.current.position.y) * 0.12;
        lidGroupRef.current.position.z += (targetZ - lidGroupRef.current.position.z) * 0.12;
        lidGroupRef.current.rotation.x += (targetRotX - lidGroupRef.current.rotation.x) * 0.12;
      }
      if (cameraRef.current) {
        const targetDist = 5.1 / zoomRef.current;
        cameraRef.current.position.z += (targetDist - cameraRef.current.position.z) * 0.14;
        cameraRef.current.position.y += (1.25 / zoomRef.current - cameraRef.current.position.y) * 0.14;
        cameraRef.current.lookAt(0, 0, 0);
      }
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      envRT.dispose();
      renderer.dispose();
    };
  }, []);

  // Rebuild current-project 3D mesh when extracted image / mode / finish / wireframe changes
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !extractedData) return;

    if (modelRootRef.current) {
      scene.remove(modelRootRef.current);
      modelRootRef.current.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          (obj as THREE.Mesh).geometry.dispose();
          const m = (obj as THREE.Mesh).material;
          if (Array.isArray(m)) m.forEach((x) => x.dispose());
          else m.dispose();
        }
      });
    }

    const primaryPaletteHex = task.consistency?.colorPalette?.[0]?.hex;
    const built = buildProject3DModel(mode, extractedData, activeFinish, wireframe, primaryPaletteHex);
    built.root.rotation.set(rotRef.current.rx, rotRef.current.ry, 0);
    scene.add(built.root);
    modelRootRef.current = built.root;
    lidGroupRef.current = built.lidGroup;
    setMeshStats({ vertices: built.vertices, triangles: built.triangles });
  }, [extractedData, mode, finishId, wireframe, task.consistency?.colorPalette]);

  const safeSlug = task.title.slice(0, 12).replace(/[\\/:*?"<>|]/g, '_');

  const [cloud3dSubmitting, setCloud3dSubmitting] = useState(false);

  const handleSubmitCloud3d = async () => {
    setCloud3dSubmitting(true);
    try {
      const refImg = task.concepts?.[0]?.image || task.artifactImage;
      const res = await api.ai3d({
        modelId: 'rocoai',
        prompt: `${task.title} 精细博物馆文创饰品/器物 3D 网格模型，高精度雕刻纹样`,
        imageUrl: refImg,
      });
      onNotify(
        res.modelUrl
          ? `云端 AI 3D 模型已生成：${res.modelUrl}`
          : `已提交云端 AI 3D 建模任务（ID: ${res.taskId || '处理中'}）`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '云端 3D 建模提交失败');
    } finally {
      setCloud3dSubmitting(false);
    }
  };

  const handleExportGLB = () => {
    if (!modelRootRef.current) return;
    const exporter = new GLTFExporter();
    exporter.parse(
      modelRootRef.current,
      (result) => {
        if (result instanceof ArrayBuffer) {
          const blob = new Blob([result], { type: 'model/gltf-binary' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `${task.code}_${safeSlug}_3D模型.glb`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 1500);
          onNotify(`已导出「${task.title}」真实 3D 模型 .GLB（${meshStats.triangles.toLocaleString()} 三角面）`);
        }
      },
      () => onNotify('导出 GLB 失败，请重试'),
      { binary: true }
    );
  };

  const handleExportOBJ = () => {
    if (!modelRootRef.current) return;
    const exporter = new OBJExporter();
    const objStr = exporter.parse(modelRootRef.current);
    const blob = new Blob([objStr], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${task.code}_${safeSlug}_3D网格.obj`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    onNotify(`已导出「${task.title}」.OBJ 3D 网格（${meshStats.vertices.toLocaleString()} 顶点）`);
  };

  const handleExportSnapshot = () => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    const a = document.createElement('a');
    a.href = renderer.domElement.toDataURL('image/png');
    a.download = `${task.code}_${safeSlug}_3D渲染图.png`;
    a.click();
    onNotify('已导出当前角度 3D 高清渲染图 (.PNG)');
  };

  return (
    <div className="w-full flex flex-col lg:flex-row gap-4 items-stretch">
      {/* Left: Real Three.js WebGL PBR 3D Viewport */}
      <div className="flex-1 min-w-0 bg-[#141818] rounded-[20px] overflow-hidden border border-[#1C1917]/[0.12] shadow-[0_14px_38px_rgba(20,24,24,0.16)] relative flex flex-col">
        <div className="absolute top-3.5 left-3.5 right-3.5 flex flex-wrap items-center justify-between gap-2 z-10 pointer-events-none">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-black/60 text-white/95 text-[11px] font-medium backdrop-blur-md border border-white/10">
            <Box className="w-3.5 h-3.5 text-[#D4B475]" />
            当前项目 3D 实图重建 · 左键 360° 拖拽 · 滚轮缩放
          </span>
          <div className="flex flex-wrap items-center gap-1.5 pointer-events-auto">
            {(
              [
                { label: '正视', rx: 0, ry: 0 },
                { label: '侧视', rx: 0, ry: Math.PI / 2 },
                { label: '俯视', rx: 1.25, ry: 0 },
                { label: '等轴测', rx: 0.24, ry: 0.45 },
              ] as const
            ).map((cam) => (
              <button
                key={cam.label}
                type="button"
                onClick={() => {
                  setAutoRotate(false);
                  rotRef.current.rx = cam.rx;
                  rotRef.current.ry = cam.ry;
                  if (cam.label === '等轴测') setZoom(1);
                }}
                className="px-2 py-1 rounded-lg bg-black/55 hover:bg-black/80 text-white/90 text-[11px] font-medium cursor-pointer backdrop-blur-md border border-white/10 whitespace-nowrap"
              >
                {cam.label}
              </button>
            ))}
            {mode === 'box' && (
              <button
                type="button"
                onClick={() => setBoxOpen((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer backdrop-blur-md border border-white/10 whitespace-nowrap ${
                  boxOpen ? 'bg-[#C8A253] text-[#141818]' : 'bg-black/55 text-white/90 hover:bg-black/75'
                }`}
              >
                <FolderOpen className="w-3 h-3" /> {boxOpen ? '闭合盒盖' : '打开盒盖'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setWireframe((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer backdrop-blur-md border border-white/10 whitespace-nowrap ${
                wireframe ? 'bg-[#135B56] text-white' : 'bg-black/55 text-white/90 hover:bg-black/75'
              }`}
            >
              <Grid3X3 className="w-3 h-3" /> 线框
            </button>
            <button
              type="button"
              onClick={() => setAutoRotate((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-black/55 hover:bg-black/75 text-white text-[11px] font-medium cursor-pointer backdrop-blur-md border border-white/10 whitespace-nowrap"
            >
              {autoRotate ? <Pause className="w-3 h-3" /> : <RotateCw className="w-3 h-3" />}
              {autoRotate ? '暂停' : '旋转'}
            </button>
          </div>
        </div>

        {analyzing && (
          <div className="absolute inset-0 z-20 bg-black/45 backdrop-blur-[2px] flex items-center justify-center">
            <div className="px-4 py-2.5 rounded-xl bg-[#181D1D]/95 border border-white/15 text-white text-xs flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-[#D4B475]" />
              正在提取当前项目轮廓与贴图重建 3D 网格...
            </div>
          </div>
        )}

        <div
          ref={containerRef}
          onWheel={(e) => {
            e.preventDefault();
            setZoom((z) =>
              Math.max(0.65, Math.min(2.1, Number((z + (e.deltaY < 0 ? 0.09 : -0.09)).toFixed(2))))
            );
          }}
          onPointerDown={(e) => {
            (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
            dragRef.current = { active: true, x: e.clientX, y: e.clientY };
          }}
          onPointerMove={(e) => {
            if (!dragRef.current.active) return;
            const dx = e.clientX - dragRef.current.x;
            const dy = e.clientY - dragRef.current.y;
            dragRef.current = { active: true, x: e.clientX, y: e.clientY };
            rotRef.current.ry += dx * 0.011;
            rotRef.current.rx = Math.max(-1.45, Math.min(1.45, rotRef.current.rx + dy * 0.011));
          }}
          onPointerUp={(e) => {
            if ((e.currentTarget as HTMLDivElement).hasPointerCapture(e.pointerId)) {
              (e.currentTarget as HTMLDivElement).releasePointerCapture(e.pointerId);
            }
            dragRef.current.active = false;
          }}
          className="w-full h-[calc(100vh-235px)] min-h-[540px] cursor-grab active:cursor-grabbing select-none"
        />

        <div className="px-4 py-2.5 bg-[#181D1D] border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/75 font-mono">
          <span>
            实图重建网格：{meshStats.vertices.toLocaleString()} 顶点 · {meshStats.triangles.toLocaleString()} 三角面 · 来源：{activeSource.label}
          </span>
          <div className="flex items-center gap-2">
            <span>缩放 {Math.round(zoom * 100)}%</span>
            <input
              type="range"
              min={65}
              max={210}
              value={Math.round(zoom * 100)}
              onChange={(e) => setZoom(Number(e.target.value) / 100)}
              className="w-24 accent-[#D4B475]"
            />
          </div>
        </div>
      </div>

      {/* Right: Spacious Fixed-Width Current-Project 3D Controls (ZERO squeezed buttons, ZERO unrelated projects!) */}
      <div className="w-full lg:w-[320px] xl:w-[336px] shrink-0 studio-card rounded-[20px] p-4 space-y-4 flex flex-col justify-between overflow-y-auto">
        <div className="space-y-4">
          <div>
            <h3 className="text-[13.5px] font-semibold text-[#1A1816] truncate" title={task.title}>
              {task.title}
            </h3>
            <p className="text-[11px] text-[#7A756D] mt-0.5">
              直接基于本项目图稿像素提取三维轮廓与真实贴图
            </p>
          </div>

          {/* Source Image Picker — STRICTLY from CURRENT project! */}
          {projectImages.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-[#5C5954] flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-[#135B56]" />
                本项目 3D 重建源图（共 {projectImages.length} 张）
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {projectImages.slice(0, 6).map((imgItem) => {
                  const selected = imgItem.id === activeSource.id;
                  return (
                    <button
                      key={imgItem.id}
                      type="button"
                      onClick={() => {
                        setSelectedSourceId(imgItem.id);
                        if (/包装|礼盒/.test(imgItem.tag)) setMode('box');
                      }}
                      className={`group rounded-xl overflow-hidden border text-left transition-all cursor-pointer ${
                        selected
                          ? 'border-[#135B56] ring-2 ring-[#135B56]/20 bg-[#E9F3F1]/40'
                          : 'border-[#1C1917]/[0.1] hover:border-[#135B56]/40 bg-white'
                      }`}
                    >
                      <div className="aspect-square bg-[#F5F4F0] overflow-hidden">
                        <img
                          src={imgItem.url}
                          alt={imgItem.label}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="px-1.5 py-1 text-[10px] font-medium text-[#1A1816] truncate">
                        {imgItem.tag}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 3D Reconstruction Geometry Mode */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-[#5C5954]">三维重建方式</div>
            <div className="space-y-1.5">
              {RECON_MODES.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setMode(opt.id)}
                  className={`w-full text-left px-3 py-2 rounded-xl border transition-all cursor-pointer ${
                    mode === opt.id
                      ? 'border-[#135B56] bg-[#E9F3F1] text-[#135B56]'
                      : 'border-[#1C1917]/[0.08] text-[#5C5954] hover:bg-[#FAF8F4]'
                  }`}
                >
                  <div className="text-xs font-semibold">{opt.label}</div>
                  <div className="text-[10.5px] opacity-75 mt-0.5 leading-snug">{opt.sub}</div>
                </button>
              ))}
            </div>
          </div>

          {/* PBR Surface Finish (applies ON TOP of current project artwork!) */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-[#5C5954]">PBR 表面材质质感</div>
            <div className="grid grid-cols-2 gap-1.5">
              {SURFACE_FINISHES.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFinishId(f.id)}
                  title={f.sub}
                  className={`flex items-center gap-2 px-2.5 py-2 rounded-xl border text-[11px] font-medium transition-all cursor-pointer text-left ${
                    finishId === f.id
                      ? 'border-[#1A1816] bg-[#1A1816] text-white'
                      : 'border-[#1C1917]/[0.08] text-[#5C5954] hover:bg-[#FAF8F4]'
                  }`}
                >
                  <span
                    className="w-3 h-3 rounded-full border border-black/15 shrink-0"
                    style={{ backgroundColor: f.swatch }}
                  />
                  <span className="truncate">{f.name.replace('原图本色 · ', '')}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Prompt / Spec notes */}
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-[#5C5954]">建模工艺备注</label>
            <textarea
              rows={2}
              value={modelPrompt}
              onChange={(e) => setModelPrompt(e.target.value)}
              className="w-full p-2.5 rounded-xl border border-[#1C1917]/[0.1] bg-[#FCFBF8] text-[11.5px] leading-relaxed focus:outline-none focus:border-[#135B56] resize-none"
            />
          </div>
        </div>

        {/* Clean Single-Line Non-Crowded Action Buttons */}
        <div className="space-y-2 pt-3 border-t border-[#1C1917]/[0.06]">
          <button
            type="button"
            disabled={analyzing}
            onClick={() => {
              setRebuildNonce((n) => n + 1);
              rotRef.current = { rx: 0.22, ry: 0.4 };
              setZoom(1);
              onNotify(`已基于当前图稿「${activeSource.label}」重新提取轮廓与 PBR 贴图`);
            }}
            className="w-full px-3.5 py-2 rounded-xl bg-[#A97C36] hover:bg-[#8E672B] text-white text-xs font-medium flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${analyzing ? 'animate-spin' : ''}`} />
            <span>{analyzing ? '正在重建 3D 网格...' : '按当前图稿重新重建 3D'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportGLB}
            className="studio-btn-primary w-full px-3.5 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>导出本地预演 3D (.GLB)</span>
          </button>
          <button
            type="button"
            disabled={cloud3dSubmitting}
            onClick={() => void handleSubmitCloud3d()}
            className="w-full px-3.5 py-2 rounded-xl bg-[#E9F3F1] hover:bg-[#D4EAE6] text-[#135B56] border border-[#135B56]/20 text-[11.5px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-55"
          >
            {cloud3dSubmitting ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <Box className="w-3.5 h-3.5 shrink-0" />}
            <span>{cloud3dSubmitting ? '正在提交云端 3D 引擎...' : '提交云端 AI 3D 建模（需配置 Roco-ai Key）'}</span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleExportOBJ}
              className="px-2.5 py-2 rounded-xl border border-[#1C1917]/[0.12] bg-white hover:bg-[#FAF8F4] text-[#1A1816] text-[11.5px] font-medium flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-[#135B56] shrink-0" />
              <span>导出 .OBJ</span>
            </button>
            <button
              type="button"
              onClick={handleExportSnapshot}
              className="px-2.5 py-2 rounded-xl border border-[#1C1917]/[0.12] bg-white hover:bg-[#FAF8F4] text-[#5C5954] text-[11.5px] font-medium flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Camera className="w-3.5 h-3.5 shrink-0" />
              <span>渲染图 .PNG</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
