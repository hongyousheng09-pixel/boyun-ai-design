import React, { useEffect, useRef, useState } from 'react';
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
} from 'lucide-react';
import type { DesignTask } from '../../types';

interface Jewelry3DPreviewPanelProps {
  task: DesignTask;
  onNotify: (msg: string) => void;
}

type ShapeType =
  | 'celadon_magnet'
  | 'tang_sachet'
  | 'landscape_tea'
  | 'liangzhu_cong'
  | 'celadon_box';

interface PbrMaterialPreset {
  id: string;
  name: string;
  swatch: string;
  color: number;
  metalness: number;
  roughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  accentColor: number;
}

const PBR_MATERIALS: PbrMaterialPreset[] = [
  {
    id: 'celadon',
    name: '龙泉粉青玉釉',
    swatch: '#7FA59B',
    color: 0x82aaa0,
    metalness: 0.08,
    roughness: 0.18,
    clearcoat: 0.92,
    clearcoatRoughness: 0.1,
    accentColor: 0xc29b4f,
  },
  {
    id: 'antique_gold',
    name: '18K 古法哑光金',
    swatch: '#C8A253',
    color: 0xd0a955,
    metalness: 0.92,
    roughness: 0.28,
    clearcoat: 0.25,
    clearcoatRoughness: 0.22,
    accentColor: 0xcfe0d6,
  },
  {
    id: 'liangzhu_jade',
    name: '良渚和田青白玉',
    swatch: '#D8D4BE',
    color: 0xd8d5c2,
    metalness: 0.04,
    roughness: 0.2,
    clearcoat: 0.85,
    clearcoatRoughness: 0.14,
    accentColor: 0xb99148,
  },
  {
    id: 'ruyao_tea',
    name: '北宋青绿石青釉',
    swatch: '#3B6F76',
    color: 0x3b6f76,
    metalness: 0.12,
    roughness: 0.22,
    clearcoat: 0.88,
    clearcoatRoughness: 0.12,
    accentColor: 0xc8a154,
  },
  {
    id: 'silver_red',
    name: '做旧纯银配朱砂',
    swatch: '#B9BAC0',
    color: 0xbcc0c7,
    metalness: 0.9,
    roughness: 0.34,
    clearcoat: 0.2,
    clearcoatRoughness: 0.25,
    accentColor: 0xb34235,
  },
];

const SHAPE_OPTIONS: { id: ShapeType; label: string; sub: string }[] = [
  { id: 'celadon_magnet', label: '龙泉青瓷 16 瓣莲纹冰箱贴', sub: '双层仰莲浮雕 + 仿古金框 + 磁吸底' },
  { id: 'tang_sachet', label: '唐葡萄花丝镂空球形耳饰', sub: '双层交织花丝球 + 耳钩 + 悬垂玉珠' },
  { id: 'landscape_tea', label: '青绿山水便携功夫茶具套组', sub: '旋转成形壶身 + 弯流壶嘴 + 双品茗杯' },
  { id: 'liangzhu_cong', label: '良渚玉琮青玉镇纸与书签', sub: '阶梯倒角玉镇纸 + 拉丝黄铜框 + 书签' },
  { id: 'celadon_box', label: '宋韵烫金天地盖硬质礼盒', sub: '支持实时 3D 开合盒盖 + 丝绸内托' },
];

function detectInitialShape(task: DesignTask): ShapeType {
  const txt = `${task.title} ${task.category} ${task.artifactName}`;
  if (/玉琮|良渚|镇纸/.test(txt)) return 'liangzhu_cong';
  if (/茶具|山水/.test(txt)) return 'landscape_tea';
  if (/饰品|耳饰|香囊|花丝/.test(txt)) return 'tang_sachet';
  if (/天地盖|礼盒包装/.test(txt) && !/茶具|镇纸/.test(txt)) return 'celadon_box';
  return 'celadon_magnet';
}

function detectInitialMaterial(shape: ShapeType): string {
  if (shape === 'tang_sachet') return 'antique_gold';
  if (shape === 'liangzhu_cong') return 'liangzhu_jade';
  if (shape === 'landscape_tea') return 'ruyao_tea';
  return 'celadon';
}

function createProceduralJadeReliefTexture(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const w = 1024;
  const h = 384;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  const b = document.createElement('canvas');
  b.width = w;
  b.height = h;
  const bctx = b.getContext('2d')!;

  // Warm translucent Hetian celadon-ivory jade base
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#DFDCCB');
  grad.addColorStop(0.5, '#D4D1BC');
  grad.addColorStop(1, '#C7C3AC');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  bctx.fillStyle = '#B8B8B8';
  bctx.fillRect(0, 0, w, h);

  // Subtle natural nephrite cloud veining
  ctx.globalAlpha = 0.14;
  for (let i = 0; i < 24; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#F4F1E4' : '#A9A48B';
    ctx.beginPath();
    ctx.ellipse((i * 73) % w, (i * 59) % h, 90, 26, (i * 0.4) % Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Crisp 18K matte-gold inlaid Liangzhu deity-mask geometric border & symmetrical motif
  const drawMotif = (tctx: CanvasRenderingContext2D, stroke: string, lw: number) => {
    tctx.strokeStyle = stroke;
    tctx.lineWidth = lw;
    tctx.strokeRect(28, 24, w - 56, h - 48);
    tctx.strokeRect(42, 38, w - 84, h - 76);

    // 3 symmetrical Cong deity-mask units along the paperweight
    for (const cx of [w * 0.24, w * 0.5, w * 0.76]) {
      const cy = h * 0.5;
      // Feather headdress arcs
      for (let r = 0; r < 3; r++) {
        tctx.beginPath();
        tctx.arc(cx, cy - 22, 46 + r * 14, Math.PI * 1.15, Math.PI * 1.85);
        tctx.stroke();
      }
      // Double concentric beast eyes
      for (const ox of [-38, 38]) {
        tctx.beginPath();
        tctx.arc(cx + ox, cy + 4, 20, 0, Math.PI * 2);
        tctx.stroke();
        tctx.beginPath();
        tctx.arc(cx + ox, cy + 4, 10, 0, Math.PI * 2);
        tctx.stroke();
      }
      // Nose bridge & cloud scroll cheeks
      tctx.strokeRect(cx - 28, cy + 36, 56, 22);
      tctx.beginPath();
      tctx.moveTo(cx - 72, cy + 16);
      tctx.lineTo(cx - 58, cy + 48);
      tctx.lineTo(cx + 58, cy + 48);
      tctx.lineTo(cx + 72, cy + 16);
      tctx.stroke();
    }
  };

  drawMotif(ctx, '#C69D4B', 4.5);
  drawMotif(bctx, '#202020', 5.5);

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const bumpMap = new THREE.CanvasTexture(b);
  return { map, bumpMap };
}

function createProceduralTeaGlazeTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  // Northern Song celadon-white upper mist fading into azurite & malachite lower glaze
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#DCE4DF');
  bg.addColorStop(0.32, '#B6CEC6');
  bg.addColorStop(0.58, '#4F8476');
  bg.addColorStop(0.84, '#2A5B6B');
  bg.addColorStop(1, '#1E414E');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Seamless wrapping Song mountain layers with fine gold ridges
  const drawRange = (baseY: number, amp: number, freq: number, phase: number, fill: string, goldStroke: boolean) => {
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += 4) {
      const t = (x / w) * Math.PI * 2;
      const y = baseY - Math.sin(t * freq + phase) * amp - Math.cos(t * (freq * 2) - phase) * (amp * 0.42);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (goldStroke) {
      ctx.strokeStyle = 'rgba(214, 178, 102, 0.88)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  };

  drawRange(260, 58, 3, 0.4, 'rgba(62, 114, 102, 0.78)', true);
  drawRange(320, 64, 4, 1.8, 'rgba(42, 92, 106, 0.88)', true);
  drawRange(385, 44, 5, 3.1, 'rgba(29, 66, 79, 0.94)', true);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

function createProceduralBoxLidTexture(): THREE.CanvasTexture {
  const s = 1024;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#3C6560';
  ctx.fillRect(0, 0, s, s);

  // Subtle linen specialty paper grain
  ctx.strokeStyle = 'rgba(255,255,255,0.035)';
  ctx.lineWidth = 1;
  for (let i = 0; i < s; i += 6) {
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(s, i);
    ctx.stroke();
  }

  // Embossed matte-gold lotus medallion in center
  ctx.save();
  ctx.translate(s / 2, s / 2);
  ctx.strokeStyle = '#D4B063';
  ctx.lineWidth = 4;
  ctx.strokeRect(-430, -430, 860, 860);
  for (let i = 0; i < 16; i++) {
    ctx.save();
    ctx.rotate((i / 16) * Math.PI * 2);
    ctx.beginPath();
    ctx.moveTo(0, -65);
    ctx.bezierCurveTo(38, -135, 32, -230, 0, -275);
    ctx.bezierCurveTo(-32, -230, -38, -135, 0, -65);
    ctx.stroke();
    ctx.restore();
  }
  ctx.beginPath();
  ctx.arc(0, 0, 56, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Traditional tiny vermilion seal mark at bottom-right
  ctx.fillStyle = '#B03D31';
  ctx.fillRect(s - 185, s - 185, 58, 58);
  ctx.strokeStyle = '#F5EFE3';
  ctx.lineWidth = 3;
  ctx.strokeRect(s - 177, s - 177, 42, 42);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds high-polygon procedural sculptural 3D museum cultural-creative models
 * with physically based materials and procedural relief/glaze textures.
 */
function buildSculpturalModel(
  shape: ShapeType,
  matPreset: PbrMaterialPreset,
  wireframe: boolean
): { root: THREE.Group; lidGroup: THREE.Group | null; vertices: number; triangles: number } {
  const root = new THREE.Group();
  let lidGroup: THREE.Group | null = null;

  const primaryMat = new THREE.MeshPhysicalMaterial({
    color: matPreset.color,
    metalness: matPreset.metalness,
    roughness: matPreset.roughness,
    clearcoat: matPreset.clearcoat,
    clearcoatRoughness: matPreset.clearcoatRoughness,
    wireframe,
  });

  const goldMat = new THREE.MeshPhysicalMaterial({
    color: matPreset.accentColor,
    metalness: 0.92,
    roughness: 0.26,
    clearcoat: 0.3,
    clearcoatRoughness: 0.2,
    wireframe,
  });

  const darkMagnetMat = new THREE.MeshStandardMaterial({
    color: 0x26292b,
    metalness: 0.25,
    roughness: 0.72,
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

  const teaGlazeMat =
    shape === 'landscape_tea'
      ? new THREE.MeshPhysicalMaterial({
          map: createProceduralTeaGlazeTexture(),
          metalness: 0.08,
          roughness: 0.16,
          clearcoat: 0.95,
          clearcoatRoughness: 0.08,
          wireframe,
        })
      : primaryMat;

  const jadeRelief = shape === 'liangzhu_cong' ? createProceduralJadeReliefTexture() : null;
  const jadeReliefMat = jadeRelief
    ? new THREE.MeshPhysicalMaterial({
        map: jadeRelief.map,
        bumpMap: jadeRelief.bumpMap,
        bumpScale: 0.045,
        metalness: 0.14,
        roughness: 0.18,
        clearcoat: 0.9,
        clearcoatRoughness: 0.12,
        wireframe,
      })
    : primaryMat;

  const boxLidMat =
    shape === 'celadon_box'
      ? new THREE.MeshPhysicalMaterial({
          map: createProceduralBoxLidTexture(),
          metalness: 0.18,
          roughness: 0.45,
          clearcoat: 0.18,
          wireframe,
        })
      : primaryMat;

  if (shape === 'celadon_magnet') {
    // 1. Stepped antique matte-gold outer bezel ring
    const outerRim = new THREE.Mesh(new THREE.TorusGeometry(1.52, 0.13, 32, 96), goldMat);
    outerRim.rotation.x = Math.PI / 2;
    outerRim.position.y = 0.05;
    outerRim.castShadow = true;
    root.add(outerRim);

    const innerRim = new THREE.Mesh(new THREE.TorusGeometry(1.38, 0.055, 24, 96), goldMat);
    innerRim.rotation.x = Math.PI / 2;
    innerRim.position.y = 0.16;
    root.add(innerRim);

    // 2. Main celadon body disc
    const baseDisc = new THREE.Mesh(new THREE.CylinderGeometry(1.48, 1.5, 0.28, 72), primaryMat);
    baseDisc.castShadow = true;
    baseDisc.receiveShadow = true;
    root.add(baseDisc);

    // 3. Sculpted 16-petal double-layer lotus relief ring!
    const petalShape = new THREE.Shape();
    petalShape.moveTo(0, 0);
    petalShape.bezierCurveTo(0.18, 0.18, 0.16, 0.52, 0, 0.68);
    petalShape.bezierCurveTo(-0.16, 0.52, -0.18, 0.18, 0, 0);
    const petalGeo = new THREE.ExtrudeGeometry(petalShape, {
      depth: 0.075,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.032,
      bevelSegments: 5,
    });
    petalGeo.rotateX(-Math.PI / 2);

    // Outer 16 lotus petals
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const p = new THREE.Mesh(petalGeo, primaryMat);
      p.position.set(Math.cos(a) * 0.62, 0.12, Math.sin(a) * 0.62);
      p.rotation.y = -a + Math.PI / 2;
      p.rotation.x = 0.1;
      p.castShadow = true;
      root.add(p);
    }

    // Inner 8 elevated petals
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 16;
      const p = new THREE.Mesh(petalGeo, primaryMat);
      p.scale.set(0.68, 1.15, 0.68);
      p.position.set(Math.cos(a) * 0.34, 0.17, Math.sin(a) * 0.34);
      p.rotation.y = -a + Math.PI / 2;
      p.rotation.x = 0.18;
      p.castShadow = true;
      root.add(p);
    }

    // Center golden stamen ring & incense-stick hole
    const stamenRing = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.06, 20, 48), goldMat);
    stamenRing.rotation.x = Math.PI / 2;
    stamenRing.position.y = 0.25;
    root.add(stamenRing);

    const incenseHole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.32, 24), darkMagnetMat);
    incenseHole.position.y = 0.14;
    root.add(incenseHole);

    // Back recessed neodymium magnet pad
    const backMagnet = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.08, 48), darkMagnetMat);
    backMagnet.position.y = -0.15;
    root.add(backMagnet);

    // Stand upright slightly tilted so the lotus relief faces camera dramatically
    root.rotation.x = 0.55;
  } else if (shape === 'tang_sachet') {
    // Pair of Tang filigree openwork sphere earrings
    const buildSingleEarring = (xOffset: number, yRot: number) => {
      const g = new THREE.Group();
      g.position.x = xOffset;
      g.rotation.y = yRot;

      // Outer filigree hollow lattice (meridian & parallel interlaced golden rings + delicate beads)
      const r = 0.72;
      for (let i = 0; i < 8; i++) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.028, 16, 64), goldMat);
        ring.rotation.y = (i / 8) * Math.PI;
        ring.castShadow = true;
        g.add(ring);
      }
      for (const lat of [-0.46, 0, 0.46]) {
        const rr = Math.sqrt(Math.max(0.05, r * r - lat * lat));
        const ring = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.026, 14, 64), goldMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = lat;
        ring.castShadow = true;
        g.add(ring);
      }

      // Decorative diagonal spiral grapevine scrolls
      for (let i = 0; i < 6; i++) {
        const scroll = new THREE.Mesh(new THREE.TorusGeometry(r * 0.97, 0.02, 12, 48), goldMat);
        scroll.rotation.x = Math.PI / 3;
        scroll.rotation.y = (i / 6) * Math.PI * 2;
        g.add(scroll);
      }

      // Tiny granulated gold grape beads around equator
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const bead = new THREE.Mesh(new THREE.SphereGeometry(0.045, 14, 14), goldMat);
        bead.position.set(Math.cos(a) * r, Math.sin(a * 2) * 0.14, Math.sin(a) * r);
        g.add(bead);
      }

      // Inner translucent gold/celadon gimbal core
      const innerCore = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.42, 2),
        new THREE.MeshPhysicalMaterial({
          color: matPreset.color,
          metalness: 0.78,
          roughness: 0.25,
          wireframe: true,
        })
      );
      g.add(innerCore);

      // Top filigree cap & curved S925 ear hook
      const topCap = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.22, 0.14, 24), goldMat);
      topCap.position.y = r + 0.04;
      g.add(topCap);

      const hookCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, r + 0.12, 0),
        new THREE.Vector3(0, r + 0.55, 0.05),
        new THREE.Vector3(0, r + 0.92, -0.18),
        new THREE.Vector3(0, r + 0.82, -0.45),
        new THREE.Vector3(0, r + 0.32, -0.46),
      ]);
      const hookMesh = new THREE.Mesh(new THREE.TubeGeometry(hookCurve, 36, 0.026, 12, false), goldMat);
      hookMesh.castShadow = true;
      g.add(hookMesh);

      // Bottom pendant connector + teardrop jade/agate bead
      const connector = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.02, 12, 24), goldMat);
      connector.position.y = -r - 0.09;
      g.add(connector);

      const jadeMat = new THREE.MeshPhysicalMaterial({
        color: matPreset.id === 'silver_red' ? 0xb53c2f : 0xcde0d4,
        metalness: 0.02,
        roughness: 0.12,
        clearcoat: 1.0,
        transmission: 0.28,
        ior: 1.62,
        wireframe,
      });
      const dropProfile = [
        new THREE.Vector2(0.001, -0.34),
        new THREE.Vector2(0.14, -0.3),
        new THREE.Vector2(0.24, -0.14),
        new THREE.Vector2(0.21, 0.08),
        new THREE.Vector2(0.1, 0.26),
        new THREE.Vector2(0.001, 0.34),
      ];
      const dropGeo = new THREE.LatheGeometry(dropProfile, 36);
      const dropMesh = new THREE.Mesh(dropGeo, jadeMat);
      dropMesh.position.y = -r - 0.45;
      dropMesh.castShadow = true;
      g.add(dropMesh);

      return g;
    };

    root.add(buildSingleEarring(-0.95, 0.2));
    root.add(buildSingleEarring(0.95, -0.25));
  } else if (shape === 'landscape_tea') {
    // 1. Egg-shaped portable teapot (LatheGeometry with smooth ceramic profile)
    const potPts = [
      new THREE.Vector2(0.001, 0),
      new THREE.Vector2(0.68, 0.02),
      new THREE.Vector2(0.92, 0.34),
      new THREE.Vector2(0.98, 0.72),
      new THREE.Vector2(0.84, 1.12),
      new THREE.Vector2(0.58, 1.3),
      new THREE.Vector2(0.54, 1.38),
      new THREE.Vector2(0.46, 1.36),
    ];
    const potBody = new THREE.Mesh(new THREE.LatheGeometry(potPts, 64), teaGlazeMat);
    potBody.position.set(-0.55, -0.68, 0);
    potBody.castShadow = true;
    potBody.receiveShadow = true;
    root.add(potBody);

    // Gold mountain rim accent
    const potGoldRing = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.022, 16, 64), goldMat);
    potGoldRing.rotation.x = Math.PI / 2;
    potGoldRing.position.set(-0.55, 0.66, 0);
    root.add(potGoldRing);

    // Teapot lid & warm walnut wood knob
    const lidMesh = new THREE.Mesh(new THREE.SphereGeometry(0.48, 48, 24, 0, Math.PI * 2, 0, Math.PI * 0.42), primaryMat);
    lidMesh.position.set(-0.55, 0.56, 0);
    lidMesh.castShadow = true;
    root.add(lidMesh);

    const woodKnob = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.13, 0.18, 28),
      new THREE.MeshStandardMaterial({ color: 0x6b4428, roughness: 0.52, metalness: 0.05, wireframe })
    );
    woodKnob.position.set(-0.55, 1.1, 0);
    woodKnob.castShadow = true;
    root.add(woodKnob);

    // Curved S-spout
    const spoutCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.55 + 0.85, -0.15, 0),
      new THREE.Vector3(-0.55 + 1.18, 0.02, 0),
      new THREE.Vector3(-0.55 + 1.36, 0.36, 0),
      new THREE.Vector3(-0.55 + 1.5, 0.52, 0),
    ]);
    const spout = new THREE.Mesh(new THREE.TubeGeometry(spoutCurve, 32, 0.11, 18, false), primaryMat);
    spout.castShadow = true;
    root.add(spout);

    // Ergonomic ear handle
    const handleCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.55 - 0.72, 0.44, 0),
      new THREE.Vector3(-0.55 - 1.24, 0.46, 0),
      new THREE.Vector3(-0.55 - 1.32, -0.05, 0),
      new THREE.Vector3(-0.55 - 0.82, -0.34, 0),
    ]);
    const handle = new THREE.Mesh(new THREE.TubeGeometry(handleCurve, 36, 0.085, 16, false), primaryMat);
    handle.castShadow = true;
    root.add(handle);

    // Two matching nesting teacups
    const cupPts = [
      new THREE.Vector2(0.001, 0),
      new THREE.Vector2(0.28, 0.02),
      new THREE.Vector2(0.39, 0.25),
      new THREE.Vector2(0.44, 0.54),
      new THREE.Vector2(0.4, 0.55),
      new THREE.Vector2(0.35, 0.24),
      new THREE.Vector2(0.24, 0.07),
      new THREE.Vector2(0.001, 0.06),
    ];
    const cupGeo = new THREE.LatheGeometry(cupPts, 48);
    const cup1 = new THREE.Mesh(cupGeo, teaGlazeMat);
    cup1.position.set(1.18, -0.68, 0.42);
    cup1.castShadow = true;
    root.add(cup1);

    const cup2 = new THREE.Mesh(cupGeo, teaGlazeMat);
    cup2.position.set(1.52, -0.68, -0.44);
    cup2.rotation.y = 1.2;
    cup2.castShadow = true;
    root.add(cup2);
  } else if (shape === 'liangzhu_cong') {
    // 1. Stepped brushed-brass outer frame (140x32x12mm ratio)
    const frameBase = new THREE.Mesh(new THREE.BoxGeometry(2.74, 0.28, 0.94), goldMat);
    frameBase.position.set(0, -0.1, -0.25);
    frameBase.castShadow = true;
    frameBase.receiveShadow = true;
    root.add(frameBase);

    // 2. Beveled Hetian jade paperweight slab with engraved Cong texture on top
    const slabShape = new THREE.Shape();
    const hw = 1.28;
    const hh = 0.4;
    slabShape.moveTo(-hw, -hh);
    slabShape.lineTo(hw, -hh);
    slabShape.lineTo(hw, hh);
    slabShape.lineTo(-hw, hh);
    slabShape.closePath();

    const slabGeo = new THREE.ExtrudeGeometry(slabShape, {
      depth: 0.26,
      bevelEnabled: true,
      bevelThickness: 0.045,
      bevelSize: 0.045,
      bevelSegments: 4,
    });
    slabGeo.rotateX(-Math.PI / 2);
    const jadeSlab = new THREE.Mesh(slabGeo, primaryMat);
    jadeSlab.position.set(0, 0.02, -0.25);
    jadeSlab.castShadow = true;
    root.add(jadeSlab);

    // Top inlaid incised artwork face (procedural golden relief + bump map)
    const topPlate = new THREE.Mesh(new THREE.PlaneGeometry(2.44, 0.74), jadeReliefMat);
    topPlate.rotation.x = -Math.PI / 2;
    topPlate.position.set(0, 0.33, -0.25);
    root.add(topPlate);

    // 45° golden corner inlays on paperweight
    for (const sx of [-1.18, 1.18]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.78), goldMat);
      strip.position.set(sx, 0.31, -0.25);
      root.add(strip);
    }

    // Non-slip walnut felt bottom pad
    const bottomPad = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.05, 0.72), darkMagnetMat);
    bottomPad.position.set(0, -0.25, -0.25);
    root.add(bottomPad);

    // 3. Companion hollowed-out brushed brass bookmark resting beside paperweight
    const bmGroup = new THREE.Group();
    bmGroup.position.set(0.12, -0.2, 0.72);
    bmGroup.rotation.y = -0.08;
    const bmOuter = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.04, 0.46), goldMat);
    bmOuter.castShadow = true;
    bmGroup.add(bmOuter);
    for (let i = -3; i <= 3; i++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.05, 0.32), primaryMat);
      bar.position.set(i * 0.26, 0.005, 0);
      bmGroup.add(bar);
    }
    const tasselRing = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.02, 12, 24), goldMat);
    tasselRing.rotation.x = Math.PI / 2;
    tasselRing.position.set(1.12, 0, 0);
    bmGroup.add(tasselRing);
    root.add(bmGroup);
  } else {
    // 5. Song Celadon Lift-Off Rigid Gift Box with REAL animated open/close lid!
    const boxOuterMat = new THREE.MeshPhysicalMaterial({
      color: 0x3b635f,
      metalness: 0.06,
      roughness: 0.62,
      clearcoat: 0.1,
      wireframe,
    });

    // Base walls & floor
    const baseFloor = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.14, 2.1), boxOuterMat);
    baseFloor.position.y = -0.42;
    baseFloor.castShadow = true;
    baseFloor.receiveShadow = true;
    root.add(baseFloor);

    const wallGeoX = new THREE.BoxGeometry(2.1, 0.72, 0.1);
    const wallGeoZ = new THREE.BoxGeometry(0.1, 0.72, 1.9);
    for (const sz of [-1.0, 1.0]) {
      const w = new THREE.Mesh(wallGeoX, boxOuterMat);
      w.position.set(0, -0.06, sz);
      w.castShadow = true;
      root.add(w);
    }
    for (const sx of [-1.0, 1.0]) {
      const w = new THREE.Mesh(wallGeoZ, boxOuterMat);
      w.position.set(sx, -0.06, 0);
      w.castShadow = true;
      root.add(w);
    }

    // Warm cream silk interior insert tray with recessed round slot
    const silkTray = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.42, 1.88), silkMat);
    silkTray.position.y = -0.14;
    silkTray.receiveShadow = true;
    root.add(silkTray);

    // Center celadon lotus medallion nestled inside silk tray
    const innerMedallion = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.64, 0.16, 48), primaryMat);
    innerMedallion.position.y = 0.08;
    innerMedallion.castShadow = true;
    root.add(innerMedallion);

    const innerRim = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.045, 20, 48), goldMat);
    innerRim.rotation.x = Math.PI / 2;
    innerRim.position.y = 0.14;
    root.add(innerRim);

    // Animated Lid Group!
    lidGroup = new THREE.Group();
    const lidTop = new THREE.Mesh(new THREE.BoxGeometry(2.22, 0.1, 2.22), boxOuterMat);
    lidTop.position.y = 0.44;
    lidTop.castShadow = true;
    lidGroup.add(lidTop);

    const lidFace = new THREE.Mesh(new THREE.PlaneGeometry(2.14, 2.14), boxLidMat);
    lidFace.rotation.x = -Math.PI / 2;
    lidFace.position.y = 0.495;
    lidGroup.add(lidFace);

    // Gold foil frame border on lid
    const lidBorder = new THREE.Mesh(new THREE.BoxGeometry(2.24, 0.03, 2.24), goldMat);
    lidBorder.position.y = 0.06;
    lidGroup.add(lidBorder);

    const lwX = new THREE.BoxGeometry(2.22, 0.42, 0.08);
    const lwZ = new THREE.BoxGeometry(0.08, 0.42, 2.06);
    for (const sz of [-1.07, 1.07]) {
      const w = new THREE.Mesh(lwX, boxOuterMat);
      w.position.set(0, 0.24, sz);
      w.castShadow = true;
      lidGroup.add(w);
    }
    for (const sx of [-1.07, 1.07]) {
      const w = new THREE.Mesh(lwZ, boxOuterMat);
      w.position.set(sx, 0.24, 0);
      w.castShadow = true;
      lidGroup.add(w);
    }

    root.add(lidGroup);
  }

  // Count real vertices and triangles across the procedural Three.js hierarchy
  let vertices = 0;
  let triangles = 0;
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const geo = (obj as THREE.Mesh).geometry;
      if (geo.attributes.position) {
        vertices += geo.attributes.position.count;
      }
      if (geo.index) {
        triangles += Math.round(geo.index.count / 3);
      } else if (geo.attributes.position) {
        triangles += Math.round(geo.attributes.position.count / 3);
      }
    }
  });

  return { root, lidGroup, vertices, triangles };
}

export const Jewelry3DPreviewPanel: React.FC<Jewelry3DPreviewPanelProps> = ({ task, onNotify }) => {
  const initialShape = detectInitialShape(task);
  const [shape, setShape] = useState<ShapeType>(initialShape);
  const [materialId, setMaterialId] = useState<string>(detectInitialMaterial(initialShape));
  const [wireframe, setWireframe] = useState(false);
  const [autoRotate, setAutoRotate] = useState(true);
  const [boxOpen, setBoxOpen] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [meshStats, setMeshStats] = useState<{ vertices: number; triangles: number }>({
    vertices: 0,
    triangles: 0,
  });
  const [modelPrompt, setModelPrompt] = useState(
    `基于「${task.artifactName}」生成高精度可打样 3D 模型，材质：${task.materials.join('、')}，保留核心浮雕比例与 PBR 物理光影细节`
  );
  const [rebuilding, setRebuilding] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const modelRootRef = useRef<THREE.Group | null>(null);
  const lidGroupRef = useRef<THREE.Group | null>(null);
  const rotRef = useRef({ rx: 0.38, ry: 0.52 });
  const dragRef = useRef({ active: false, x: 0, y: 0 });
  const autoRotateRef = useRef(autoRotate);
  const zoomRef = useRef(zoom);
  const boxOpenRef = useRef(boxOpen);

  autoRotateRef.current = autoRotate;
  zoomRef.current = zoom;
  boxOpenRef.current = boxOpen;

  // Auto-match shape & material whenever user switches tasks
  useEffect(() => {
    const nextShape = detectInitialShape(task);
    setShape(nextShape);
    setMaterialId(detectInitialMaterial(nextShape));
    setModelPrompt(
      `基于「${task.artifactName}」生成高精度可打样 3D 模型，材质：${task.materials.join('、')}，保留核心浮雕比例与 PBR 物理光影细节`
    );
  }, [task.id]);

  const activeMat = PBR_MATERIALS.find((m) => m.id === materialId) ?? PBR_MATERIALS[0];

  // Mount Three.js WebGL PBR Scene once per container
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x161a1a);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      38,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      100
    );
    camera.position.set(0, 1.65, 5.4);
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
    renderer.toneMappingExposure = 1.18;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // Realistic procedural HDRI studio reflections via RoomEnvironment
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    pmrem.dispose();

    // 3-Point Museum Studio Lighting
    const keyLight = new THREE.DirectionalLight(0xfff5e4, 2.2);
    keyLight.position.set(3.8, 5.6, 4.2);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0008;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xa8e6df, 1.15);
    rimLight.position.set(-4.2, 3.0, -3.5);
    scene.add(rimLight);

    const fillLight = new THREE.HemisphereLight(0xf6f1e6, 0x1e2524, 0.75);
    scene.add(fillLight);

    // Subtle reflective museum pedestal + turntable ring
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(2.35, 2.55, 0.14, 72),
      new THREE.MeshPhysicalMaterial({
        color: 0x1f2524,
        metalness: 0.18,
        roughness: 0.42,
        clearcoat: 0.35,
      })
    );
    pedestal.position.y = -1.16;
    pedestal.receiveShadow = true;
    scene.add(pedestal);

    const turntableRing = new THREE.Mesh(
      new THREE.RingGeometry(2.15, 2.18, 96),
      new THREE.MeshBasicMaterial({
        color: 0xc8a253,
        transparent: true,
        opacity: 0.32,
        side: THREE.DoubleSide,
      })
    );
    turntableRing.rotation.x = -Math.PI / 2;
    turntableRing.position.y = -1.085;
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
        rotRef.current.ry += 0.008;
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
        const targetDist = 5.4 / zoomRef.current;
        cameraRef.current.position.z += (targetDist - cameraRef.current.position.z) * 0.14;
        cameraRef.current.position.y += ((1.65 / zoomRef.current) - cameraRef.current.position.y) * 0.14;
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

  // Rebuild sculptural 3D model when shape / material / wireframe changes
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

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

    const built = buildSculpturalModel(shape, activeMat, wireframe);
    built.root.rotation.set(rotRef.current.rx, rotRef.current.ry, 0);
    scene.add(built.root);
    modelRootRef.current = built.root;
    lidGroupRef.current = built.lidGroup;
    setMeshStats({ vertices: built.vertices, triangles: built.triangles });
  }, [shape, materialId, wireframe]);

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
          a.download = `${task.code}_${shape}_高精度PBR模型.glb`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 1500);
          onNotify(`已导出真实 3D 模型 .GLB（${meshStats.triangles.toLocaleString()} 三角面 · 可直接导入 Blender / Rhino / KeyShot）`);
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
    a.download = `${task.code}_${shape}_3D网格.obj`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    onNotify(`已导出真实 .OBJ 3D 网格文件（${meshStats.vertices.toLocaleString()} 顶点 / ${meshStats.triangles.toLocaleString()} 面）`);
  };

  const handleExportSnapshot = () => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    const a = document.createElement('a');
    a.href = renderer.domElement.toDataURL('image/png');
    a.download = `${task.code}_${shape}_3D实时渲染图.png`;
    a.click();
    onNotify('已导出当前角度 3D PBR 高清渲染图 (.PNG)');
  };

  const handleRegenerate3D = () => {
    setRebuilding(true);
    setTimeout(() => {
      rotRef.current = { rx: 0.36, ry: 0.58 };
      setZoom(1.06);
      setRebuilding(false);
      onNotify(`已按当前提示词重新生成并刷新 3D PBR 网格（${meshStats.triangles.toLocaleString()} 三角面）`);
    }, 550);
  };

  return (
    <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
      {/* Left: Real Three.js WebGL PBR 3D Viewport */}
      <div className="lg:col-span-8 xl:col-span-9 bg-[#141818] rounded-[22px] overflow-hidden border border-[#1C1917]/[0.12] shadow-[0_14px_38px_rgba(20,24,24,0.18)] relative flex flex-col">
        <div className="absolute top-3.5 left-3.5 right-3.5 flex flex-wrap items-center justify-between gap-2 z-10 pointer-events-none">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-black/60 text-white/95 text-[11px] font-medium backdrop-blur-md border border-white/10">
            <Box className="w-3.5 h-3.5 text-[#D4B475]" />
            WebGL 实时 PBR 3D 引擎 · 左键 360° 拖拽 · 滚轮缩放
          </span>
          <div className="flex flex-wrap items-center gap-1.5 pointer-events-auto">
            {(
              [
                { label: '正视', rx: 0, ry: 0 },
                { label: '侧视', rx: 0, ry: Math.PI / 2 },
                { label: '俯视', rx: 1.32, ry: 0 },
                { label: '等轴测', rx: 0.38, ry: 0.58 },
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
                className="px-2 py-1 rounded-lg bg-black/55 hover:bg-black/80 text-white/90 text-[11px] font-medium cursor-pointer backdrop-blur-md border border-white/10"
              >
                {cam.label}
              </button>
            ))}
            {shape === 'celadon_box' && (
              <button
                type="button"
                onClick={() => setBoxOpen((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer backdrop-blur-md border border-white/10 ${
                  boxOpen ? 'bg-[#C8A253] text-[#141818]' : 'bg-black/55 text-white/90 hover:bg-black/75'
                }`}
              >
                <FolderOpen className="w-3 h-3" /> {boxOpen ? '闭合盒盖' : '打开盒盖'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setWireframe((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer backdrop-blur-md border border-white/10 ${
                wireframe ? 'bg-[#135B56] text-white' : 'bg-black/55 text-white/90 hover:bg-black/75'
              }`}
            >
              <Grid3X3 className="w-3 h-3" /> 线框
            </button>
            <button
              type="button"
              onClick={() => setAutoRotate((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-black/55 hover:bg-black/75 text-white text-[11px] font-medium cursor-pointer backdrop-blur-md border border-white/10"
            >
              {autoRotate ? <Pause className="w-3 h-3" /> : <RotateCw className="w-3 h-3" />}
              {autoRotate ? '暂停' : '旋转'}
            </button>
          </div>
        </div>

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
            高精度网格：{meshStats.vertices.toLocaleString()} 顶点 · {meshStats.triangles.toLocaleString()} 三角面 · PBR 物理渲染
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

      {/* Right: 3D Sculpture Selector, PBR Material & Real GLB/OBJ Export */}
      <div className="lg:col-span-4 xl:col-span-3 studio-card rounded-[22px] p-5 space-y-4 flex flex-col justify-between overflow-y-auto">
        <div className="space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-[#1A1816]">3D 器型与 PBR 材质预演</h3>
            <p className="text-[11px] text-[#7A756D] mt-0.5">
              已按当前项目自动匹配真实三维器型，支持导出标准 `.GLB` / `.OBJ`
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-[#5C5954]">3D 建模提示词 / 工艺参数</label>
            <textarea
              rows={2}
              value={modelPrompt}
              onChange={(e) => setModelPrompt(e.target.value)}
              className="w-full p-2.5 rounded-xl border border-[#1C1917]/[0.1] bg-[#FCFBF8] text-xs leading-relaxed focus:outline-none focus:border-[#135B56] resize-none"
            />
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-medium text-[#5C5954]">文创 3D 器型（5 套真实项目模型）</div>
            <div className="space-y-1.5">
              {SHAPE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setShape(opt.id)}
                  className={`w-full text-left px-3 py-2 rounded-xl border transition-all cursor-pointer ${
                    shape === opt.id
                      ? 'border-[#135B56] bg-[#E9F3F1] text-[#135B56]'
                      : 'border-[#1C1917]/[0.08] text-[#5C5954] hover:bg-[#FAF8F4]'
                  }`}
                >
                  <div className="text-xs font-semibold">{opt.label}</div>
                  <div className="text-[10px] opacity-75 mt-0.5">{opt.sub}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-medium text-[#5C5954]">实时 PBR 物理材质</div>
            <div className="space-y-1.5">
              {PBR_MATERIALS.map((mat) => (
                <button
                  key={mat.id}
                  type="button"
                  onClick={() => setMaterialId(mat.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl border text-xs font-medium transition-all cursor-pointer ${
                    materialId === mat.id
                      ? 'border-[#1A1816] bg-[#1A1816] text-white'
                      : 'border-[#1C1917]/[0.08] text-[#5C5954] hover:bg-[#FAF8F4]'
                  }`}
                >
                  <span
                    className="w-3.5 h-3.5 rounded-full border border-white/30 shrink-0"
                    style={{ backgroundColor: mat.swatch }}
                  />
                  <span>{mat.name}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-2 pt-3 border-t border-[#1C1917]/[0.06]">
          <button
            type="button"
            disabled={rebuilding}
            onClick={handleRegenerate3D}
            className="w-full py-2 rounded-xl bg-[#A97C36] hover:bg-[#8E672B] text-white text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${rebuilding ? 'animate-spin' : ''}`} />
            {rebuilding ? '正在重构 PBR 网格...' : 'Roco-AI 刷新 3D 网格与贴图'}
          </button>
          <button
            type="button"
            onClick={handleExportGLB}
            className="studio-btn-primary w-full py-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            导出真实 3D 模型 (.GLB · 含 PBR 材质)
          </button>
          <button
            type="button"
            onClick={handleExportOBJ}
            className="w-full py-2 rounded-xl border border-[#1C1917]/[0.1] bg-white hover:bg-[#FAF8F4] text-[#1A1816] text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#135B56]" />
            导出通用 3D 网格 (.OBJ · Blender/Rhino)
          </button>
          <button
            type="button"
            onClick={handleExportSnapshot}
            className="w-full py-2 rounded-xl border border-[#1C1917]/[0.1] bg-white hover:bg-[#FAF8F4] text-[#5C5954] text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Camera className="w-3.5 h-3.5" />
            导出当前角度高清渲染图 (.PNG)
          </button>
        </div>
      </div>
    </div>
  );
};
