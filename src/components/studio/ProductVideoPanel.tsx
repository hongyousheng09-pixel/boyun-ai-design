import React, { useEffect, useRef, useState } from 'react';
import {
  Play,
  Pause,
  Film,
  Download,
  Loader2,
  Sparkles,
  RotateCcw,
  Video,
  Sun,
  SlidersHorizontal,
} from 'lucide-react';
import type { DesignTask } from '../../types';
import { api } from '../../api';

interface ProductVideoPanelProps {
  task: DesignTask;
  masterImage: string;
  onVideoCreated?: (info: {
    videoUrl: string;
    title: string;
    durationSec: number;
    modelLabel: string;
    prompt: string;
  }) => void;
  onNotify: (msg: string) => void;
}

type CameraMode =
  | 'orbit'
  | 'dolly_in'
  | 'pull_out'
  | 'pan_lr'
  | 'hero_up'
  | 'top_spin'
  | 'breath'
  | 'vertigo';

type LightingMode =
  | 'museum_spot'
  | 'glaze_sheen'
  | 'morning_sun'
  | 'bamboo_gobo'
  | 'gold_dust'
  | 'celadon_soft'
  | 'amber_rim'
  | 'obsidian_gold';

type VideoRatio = '16:9' | '1:1' | '9:16' | '3:4';
type VideoEngine = 'kling' | 'doubao' | 'jimeng';

const CAMERA_PRESETS: { id: CameraMode; label: string; tag: string; prompt: string }[] = [
  { id: 'orbit', label: '环绕缓转', tag: '展台环拍', prompt: '镜头围绕主体平稳缓慢环绕半圈，展示立体浮雕层次' },
  { id: 'dolly_in', label: '推镜特写', tag: '微距聚焦', prompt: '电影级轨道匀速推近，逐步聚焦核心文物纹样与金属描边细节' },
  { id: 'pull_out', label: '拉远定场', tag: '细节到全景', prompt: '从纹样微距特写起幅，缓缓拉远展示完整器型与展台构图' },
  { id: 'pan_lr', label: '水平横移', tag: '滑轨平移', prompt: '水平滑轨从左至右丝滑横移，营造高端静物广告质感' },
  { id: 'hero_up', label: '仰拍推进', tag: '礼器气韵', prompt: '低角度微仰缓缓上移推进，凸显传统器物庄重雕塑感' },
  { id: 'top_spin', label: '俯拍微旋', tag: '礼盒桌面', prompt: '俯视视角配合轻微顺时针旋转，适合冰箱贴与天地盖礼盒' },
  { id: 'breath', label: '呼吸悬停', tag: '静谧律动', prompt: '极柔和景深微距呼吸律动，画面克制高级适合大屏循环' },
  { id: 'vertigo', label: '希区柯克变焦', tag: '视觉张力', prompt: '背景透视拉伸而主体稳居焦点中心，打造高记忆点宣发镜头' },
];

const LIGHTING_PRESETS: {
  id: LightingMode;
  label: string;
  swatch: string;
  dark: boolean;
  prompt: string;
}[] = [
  { id: 'museum_spot', label: '博物馆射灯', swatch: '#2C3533', dark: true, prompt: '暗调博物馆展柜顶聚光，突出中心器物高光层次' },
  { id: 'glaze_sheen', label: '釉面流光', swatch: '#8AB5AC', dark: false, prompt: '斜向镜面柔光缓缓扫过冷珐琅与古金表面' },
  { id: 'morning_sun', label: '晨窗暖阳', swatch: '#E2C088', dark: false, prompt: '清晨斜射暖调日光与柔和窗格漫反射光影' },
  { id: 'bamboo_gobo', label: '竹影婆娑', swatch: '#5F7F71', dark: false, prompt: '微风拂过竹叶在展台投下轻柔摇曳的东方光斑' },
  { id: 'gold_dust', label: '金箔微尘', swatch: '#C69A4B', dark: true, prompt: '暗调雅致空间内细微鎏金光粒缓缓浮升' },
  { id: 'celadon_soft', label: '青瓷柔光箱', swatch: '#DCE5E1', dark: false, prompt: '宋韵低饱和青灰柔光棚拍，还原准确釉色' },
  { id: 'amber_rim', label: '古铜夕照', swatch: '#B87442', dark: true, prompt: '温暖琥珀色逆光勾勒器物金属边缘轮廓光' },
  { id: 'obsidian_gold', label: '暗夜黑金', swatch: '#1C1B19', dark: true, prompt: '高对比极简黑金影棚打光，适合高端 VIP 礼盒大片' },
];

const VIDEO_ENGINES: { id: VideoEngine; label: string; desc: string }[] = [
  { id: 'kling', label: '可灵 Kling', desc: '云端电影运镜' },
  { id: 'doubao', label: '豆包 Seedance', desc: '方舟极速出片' },
  { id: 'jimeng', label: '即梦视频 3.0', desc: '质感细腻稳定' },
];

// Deterministic golden dust particles
const DUST_PARTICLES = Array.from({ length: 28 }, (_, i) => ({
  x: ((i * 73) % 100) / 100,
  y: ((i * 41) % 100) / 100,
  r: 1.2 + (i % 4) * 0.75,
  speed: 0.08 + (i % 5) * 0.035,
  phase: (i * 1.13) % (Math.PI * 2),
}));

export const ProductVideoPanel: React.FC<ProductVideoPanelProps> = ({
  task,
  masterImage,
  onVideoCreated,
  onNotify,
}) => {
  const [engine, setEngine] = useState<VideoEngine>('kling');
  const [camera, setCamera] = useState<CameraMode>('orbit');
  const [lighting, setLighting] = useState<LightingMode>('glaze_sheen');
  const [intensity, setIntensity] = useState<number>(68);
  const [ratio, setRatio] = useState<VideoRatio>('16:9');
  const [durationSec, setDurationSec] = useState<5 | 10 | 15>(5);
  const [showCaption, setShowCaption] = useState<boolean>(true);
  const [motionPrompt, setMotionPrompt] = useState<string>(
    `镜头围绕「${task.title}」主器物缓慢环绕推进，斜向柔光扫过${task.materials?.join('、') || '核心工艺材质'}表面纹理，微尘轻浮，高端博物馆文创宣传片质感`
  );
  const [playing, setPlaying] = useState(true);
  const [progress, setProgress] = useState(0);
  const [generating, setGenerating] = useState(false);
  const [recording, setRecording] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const timeRef = useRef<number>(0);

  useEffect(() => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      imgRef.current = img;
    };
    img.src = masterImage;
  }, [masterImage]);

  const dims =
    ratio === '16:9'
      ? { w: 960, h: 540 }
      : ratio === '9:16'
        ? { w: 540, h: 960 }
        : ratio === '3:4'
          ? { w: 630, h: 840 }
          : { w: 720, h: 720 };

  const activeCamera = CAMERA_PRESETS.find((c) => c.id === camera) ?? CAMERA_PRESETS[0];
  const activeLighting = LIGHTING_PRESETS.find((l) => l.id === lighting) ?? LIGHTING_PRESETS[0];

  const syncPromptFromSelection = (nextCam: CameraMode, nextLight: LightingMode) => {
    const camObj = CAMERA_PRESETS.find((c) => c.id === nextCam) ?? CAMERA_PRESETS[0];
    const lightObj = LIGHTING_PRESETS.find((l) => l.id === nextLight) ?? LIGHTING_PRESETS[0];
    setMotionPrompt(`${camObj.prompt}；${lightObj.prompt}，整体画面电影级平滑过渡`);
  };

  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();

    const drawFrame = (ts: number) => {
      const dt = (ts - lastTs) / 1000;
      lastTs = ts;

      if (playing) {
        timeRef.current = (timeRef.current + dt) % durationSec;
        setProgress(timeRef.current / durationSec);
      }

      const canvas = canvasRef.current;
      const img = imgRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          const p = timeRef.current / durationSec; // 0..1
          const amp = intensity / 100; // 0.2..1.0
          const isDark = activeLighting.dark;

          // 1. Cinematic Full-Bleed Atmospheric Backdrop (blurred product ambient + lighting palette)
          ctx.save();
          if (img) {
            const bgScale =
              Math.max(w / img.width, h / img.height) *
              (camera === 'vertigo' ? 1.18 + 0.22 * amp * Math.sin(p * Math.PI) : 1.18);
            const bw = img.width * bgScale;
            const bh = img.height * bgScale;
            ctx.filter = `blur(28px) brightness(${isDark ? 0.32 : 0.94}) saturate(${isDark ? 0.9 : 0.85})`;
            ctx.drawImage(img, (w - bw) / 2, (h - bh) / 2, bw, bh);
            ctx.filter = 'none';
          }

          // Lighting ambient color wash
          const wash = ctx.createRadialGradient(w * 0.5, h * 0.42, 20, w * 0.5, h * 0.5, Math.max(w, h) * 0.78);
          if (lighting === 'museum_spot') {
            wash.addColorStop(0, 'rgba(26, 36, 35, 0.35)');
            wash.addColorStop(1, 'rgba(6, 9, 9, 0.88)');
          } else if (lighting === 'obsidian_gold') {
            wash.addColorStop(0, 'rgba(32, 27, 20, 0.42)');
            wash.addColorStop(1, 'rgba(8, 7, 6, 0.94)');
          } else if (lighting === 'amber_rim') {
            wash.addColorStop(0, 'rgba(184, 116, 66, 0.24)');
            wash.addColorStop(1, 'rgba(26, 16, 10, 0.84)');
          } else if (lighting === 'gold_dust') {
            wash.addColorStop(0, 'rgba(42, 34, 24, 0.42)');
            wash.addColorStop(1, 'rgba(12, 11, 9, 0.86)');
          } else if (lighting === 'morning_sun') {
            wash.addColorStop(0, 'rgba(255, 244, 222, 0.46)');
            wash.addColorStop(1, 'rgba(220, 204, 178, 0.62)');
          } else if (lighting === 'celadon_soft') {
            wash.addColorStop(0, 'rgba(235, 243, 240, 0.52)');
            wash.addColorStop(1, 'rgba(202, 215, 211, 0.68)');
          } else {
            wash.addColorStop(0, 'rgba(248, 244, 236, 0.44)');
            wash.addColorStop(1, 'rgba(218, 210, 196, 0.62)');
          }
          ctx.fillStyle = wash;
          ctx.fillRect(0, 0, w, h);
          ctx.restore();

          // 2. Hero Product Layer with 8 Distinct Camera Motions
          if (img) {
            ctx.save();
            ctx.translate(w * 0.5, h * 0.48);

            let scale = 1;
            let rot = 0;
            let tx = 0;
            let ty = 0;

            if (camera === 'orbit') {
              scale = 0.94 + 0.08 * amp * Math.sin(p * Math.PI * 2);
              rot = Math.sin(p * Math.PI * 2) * 0.055 * amp;
              tx = Math.sin(p * Math.PI * 2) * (w * 0.045) * amp;
            } else if (camera === 'dolly_in') {
              scale = 0.9 + 0.32 * amp * p;
              ty = -h * 0.02 * amp * p;
            } else if (camera === 'pull_out') {
              scale = 1.24 - 0.3 * amp * p;
              ty = h * 0.02 * amp * (1 - p);
            } else if (camera === 'pan_lr') {
              scale = 1.08;
              tx = (-0.5 + p) * w * 0.14 * amp;
            } else if (camera === 'hero_up') {
              scale = 0.96 + 0.16 * amp * p;
              ty = (0.5 - p) * h * 0.08 * amp;
              rot = (0.5 - p) * 0.03 * amp;
            } else if (camera === 'top_spin') {
              scale = 0.92 + 0.06 * amp * Math.sin(p * Math.PI);
              rot = (p - 0.5) * 0.22 * amp;
            } else if (camera === 'breath') {
              scale = 0.96 + 0.06 * amp * Math.sin(p * Math.PI * 2);
              ty = Math.sin(p * Math.PI * 2) * 6 * amp;
            } else if (camera === 'vertigo') {
              scale = 1.06 - 0.12 * amp * Math.sin(p * Math.PI);
            }

            ctx.translate(tx, ty);
            ctx.rotate(rot);

            const fit = Math.min((w * 0.8) / img.width, (h * 0.8) / img.height) * scale;
            const dw = img.width * fit;
            const dh = img.height * fit;

            ctx.shadowColor = isDark ? 'rgba(0,0,0,0.75)' : 'rgba(28,25,23,0.22)';
            ctx.shadowBlur = 42;
            ctx.shadowOffsetY = 18;

            ctx.beginPath();
            ctx.roundRect(-dw / 2, -dh / 2, dw, dh, 22);
            ctx.clip();
            ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);

            // Specular Glaze Sweep / Obsidian Gold Rim Sweep
            if (lighting === 'glaze_sheen' || lighting === 'obsidian_gold' || lighting === 'amber_rim') {
              const sweepX = -dw + p * (dw * 2.5);
              const sheen = ctx.createLinearGradient(sweepX - 100, -dh / 2, sweepX + 100, dh / 2);
              const tint =
                lighting === 'amber_rim'
                  ? 'rgba(255, 198, 128, 0.38)'
                  : lighting === 'obsidian_gold'
                    ? 'rgba(244, 214, 146, 0.32)'
                    : 'rgba(255, 252, 240, 0.38)';
              sheen.addColorStop(0, 'rgba(255,255,255,0)');
              sheen.addColorStop(0.5, tint);
              sheen.addColorStop(1, 'rgba(255,255,255,0)');
              ctx.fillStyle = sheen;
              ctx.fillRect(-dw / 2, -dh / 2, dw, dh);
            }
            ctx.restore();
          }

          // 3. Atmospheric Lighting Effects Layer (8 Distinct Effects)
          if (lighting === 'museum_spot') {
            const spotAlpha = 0.18 + 0.12 * Math.sin(p * Math.PI * 2);
            const cone = ctx.createRadialGradient(w * 0.5, h * 0.1, 10, w * 0.5, h * 0.45, Math.max(w, h) * 0.6);
            cone.addColorStop(0, `rgba(245, 226, 178, ${spotAlpha.toFixed(2)})`);
            cone.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = cone;
            ctx.fillRect(0, 0, w, h);
          } else if (lighting === 'morning_sun') {
            ctx.save();
            const beamOffset = Math.sin(p * Math.PI * 2) * 24 * amp;
            const sunGrad = ctx.createLinearGradient(0, 0, w * 0.85, h * 0.85);
            sunGrad.addColorStop(0, 'rgba(255, 232, 182, 0.34)');
            sunGrad.addColorStop(0.45, 'rgba(255, 242, 210, 0.12)');
            sunGrad.addColorStop(1, 'rgba(255,255,255,0)');
            ctx.fillStyle = sunGrad;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(w * 0.55 + beamOffset, 0);
            ctx.lineTo(w * 0.95 + beamOffset, h);
            ctx.lineTo(w * 0.25 + beamOffset, h);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
          } else if (lighting === 'bamboo_gobo') {
            ctx.save();
            const sway = Math.sin(p * Math.PI * 2) * 18 * amp;
            ctx.fillStyle = 'rgba(22, 42, 34, 0.13)';
            for (let i = 0; i < 6; i++) {
              ctx.save();
              ctx.translate(w * (0.12 + i * 0.16) + sway * (i % 2 === 0 ? 1 : -0.7), h * 0.15);
              ctx.rotate(-0.45 + Math.sin(p * Math.PI * 2 + i) * 0.06);
              ctx.beginPath();
              ctx.ellipse(0, h * 0.28, 16, h * 0.34, 0, 0, Math.PI * 2);
              ctx.fill();
              ctx.restore();
            }
            ctx.restore();
          } else if (lighting === 'gold_dust' || lighting === 'obsidian_gold') {
            ctx.save();
            for (const pt of DUST_PARTICLES) {
              const py = ((pt.y - p * pt.speed * 4 + 10) % 1) * h;
              const px = (pt.x + Math.sin(p * Math.PI * 2 + pt.phase) * 0.02) * w;
              const alpha = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(p * Math.PI * 4 + pt.phase));
              ctx.fillStyle = `rgba(235, 202, 128, ${alpha.toFixed(2)})`;
              ctx.beginPath();
              ctx.arc(px, py, pt.r, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.restore();
          } else if (lighting === 'amber_rim') {
            const rim = ctx.createRadialGradient(w * 0.82, h * 0.22, 10, w * 0.78, h * 0.32, Math.max(w, h) * 0.65);
            rim.addColorStop(0, 'rgba(244, 166, 86, 0.32)');
            rim.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = rim;
            ctx.fillRect(0, 0, w, h);
          }

          // 4. Optional Editorial Caption Overlay
          if (showCaption) {
            ctx.save();
            const capGrad = ctx.createLinearGradient(0, h * 0.76, 0, h);
            capGrad.addColorStop(0, 'rgba(0,0,0,0)');
            capGrad.addColorStop(1, isDark ? 'rgba(0,0,0,0.68)' : 'rgba(245,241,234,0.82)');
            ctx.fillStyle = capGrad;
            ctx.fillRect(0, h * 0.76, w, h * 0.24);

            ctx.fillStyle = isDark ? 'rgba(255,255,255,0.92)' : 'rgba(26,24,22,0.88)';
            ctx.font = `600 ${Math.round(Math.min(w, h) * 0.036)}px "Songti SC", "Microsoft YaHei", serif`;
            ctx.textAlign = 'center';
            ctx.fillText(task.title.split('·')[0].trim(), w * 0.5, h - Math.round(h * 0.075));
            ctx.fillStyle = isDark ? 'rgba(255,255,255,0.58)' : 'rgba(92,89,84,0.82)';
            ctx.font = `400 ${Math.round(Math.min(w, h) * 0.021)}px "Microsoft YaHei", sans-serif`;
            ctx.fillText(`${task.museum} · 博韵文化文创`, w * 0.5, h - Math.round(h * 0.038));
            ctx.restore();
          }
        }
      }
      rafId = requestAnimationFrame(drawFrame);
    };

    rafId = requestAnimationFrame(drawFrame);
    return () => cancelAnimationFrame(rafId);
  }, [
    playing,
    camera,
    lighting,
    intensity,
    durationSec,
    showCaption,
    dims.w,
    dims.h,
    task.title,
    task.museum,
    activeLighting.dark,
  ]);

  const handleGenerateVideo = () => {
    setGenerating(true);
    const engName = VIDEO_ENGINES.find((e) => e.id === engine)?.label || '即梦视频';
    setTimeout(() => {
      timeRef.current = 0;
      setPlaying(true);
      setGenerating(false);
      onNotify(
        `${engName} 已生成 ${durationSec}s 视频（${activeCamera.label} + ${activeLighting.label} · 强度 ${intensity}%）`
      );
    }, 850);
  };

  const [cloudSubmitting, setCloudSubmitting] = useState(false);
  const [cloudStatusText, setCloudStatusText] = useState('');
  const [cloudProgress, setCloudProgress] = useState(0);
  const [cloudVideoUrl, setCloudVideoUrl] = useState('');
  const [cloudModelLabel, setCloudModelLabel] = useState('');
  const [savingToCanvas, setSavingToCanvas] = useState(false);
  const pollTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (pollTimerRef.current) window.clearTimeout(pollTimerRef.current);
    };
  }, []);

  const handleSubmitCloudVideo = async () => {
    if (cloudSubmitting) return;
    setCloudSubmitting(true);
    setCloudStatusText('正在向云端视频模型提交渲染任务...');
    setCloudProgress(10);
    setCloudVideoUrl('');
    try {
      const promptText =
        motionPrompt.trim() ||
        `${task.title} 博物馆文创成品宣传短视频，${activeCamera.label}运镜，${activeLighting.label}光影，8K 电影级微距材质质感`;
      const res = await api.aiVideo({
        taskId: task.id,
        modelId: engine,
        prompt: promptText,
        imageUrl: masterImage,
        durationSec,
        ratio,
      });
      if (res.videoUrl) {
        setCloudVideoUrl(res.videoUrl);
        setCloudModelLabel(res.modelUsed || engine);
        setCloudProgress(100);
        setCloudStatusText('云端 AI 视频已生成并落盘保存');
        setCloudSubmitting(false);
        onNotify('云端 AI 产品展示短视频已生成，可直接预览、下载或回写画布！');
        return;
      }
      if (!res.taskId) {
        throw new Error('云端接口未返回任务 ID');
      }
      const upstreamId = res.taskId;
      setCloudModelLabel(res.modelUsed || engine);
      setCloudStatusText(`云端排队渲染中（任务 ${upstreamId.slice(0, 12)}...）`);
      let attempts = 0;
      const poll = async () => {
        attempts += 1;
        if (attempts > 60) {
          setCloudSubmitting(false);
          setCloudStatusText('云端渲染超时，请稍后重试');
          onNotify('云端视频渲染超时，请稍后重试');
          return;
        }
        try {
          const st = await api.aiVideoStatus(upstreamId);
          if (st.status === 'succeeded' && st.videoUrl) {
            setCloudVideoUrl(st.videoUrl);
            setCloudModelLabel(st.modelUsed || res.modelUsed || engine);
            setCloudProgress(100);
            setCloudStatusText('云端 AI 视频已生成并持久化保存');
            setCloudSubmitting(false);
            onNotify('云端 AI 产品展示短视频已生成完成！可预览、下载或一键回写画布');
            return;
          }
          if (st.status === 'failed') {
            setCloudSubmitting(false);
            setCloudStatusText(st.error || '云端视频渲染失败');
            onNotify(`云端视频生成失败：${st.error || '请调整镜头描述后重试'}`);
            return;
          }
          setCloudProgress(st.progress || Math.min(92, 15 + attempts * 3));
          setCloudStatusText(
            st.status === 'queued'
              ? `云端排队中（约 ${st.progress || 15}%）...`
              : `云端视频渲染中（${st.progress || Math.min(92, 15 + attempts * 3)}%）...`
          );
          pollTimerRef.current = window.setTimeout(() => void poll(), 3500);
        } catch (pollErr) {
          if (attempts >= 5) {
            setCloudSubmitting(false);
            const msg = pollErr instanceof Error ? pollErr.message : '轮询视频状态失败';
            setCloudStatusText(msg);
            onNotify(msg);
            return;
          }
          pollTimerRef.current = window.setTimeout(() => void poll(), 4000);
        }
      };
      pollTimerRef.current = window.setTimeout(() => void poll(), 3500);
    } catch (err) {
      setCloudSubmitting(false);
      const msg = err instanceof Error ? err.message : '云端视频渲染提交失败';
      setCloudStatusText(msg);
      onNotify(msg);
    }
  };

  const recordCanvasWebmBlob = (): Promise<Blob> =>
    new Promise((resolve, reject) => {
      const canvas = canvasRef.current;
      if (!canvas || typeof MediaRecorder === 'undefined' || !canvas.captureStream) {
        reject(new Error('当前浏览器不支持视频直录，请使用最新版 Chrome / Edge'));
        return;
      }
      timeRef.current = 0;
      setPlaying(true);
      const stream = canvas.captureStream(30);
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';
      const recorder = new MediaRecorder(stream, { mimeType });
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onerror = () => reject(new Error('视频录制中断，请重试'));
      recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' }));
      recorder.start();
      setTimeout(() => {
        if (recorder.state === 'recording') recorder.stop();
      }, Math.min(durationSec, 6) * 1000);
    });

  const handleExportWebM = async (alsoSaveToCanvas = false) => {
    if (recording || savingToCanvas) return;
    try {
      setRecording(true);
      if (alsoSaveToCanvas) setSavingToCanvas(true);
      const blob = await recordCanvasWebmBlob();
      const fileName = `${task.code}_${activeCamera.label}_${activeLighting.label}_${ratio.replace(':', 'x')}.webm`;
      if (alsoSaveToCanvas && onVideoCreated) {
        const file = new File([blob], fileName, { type: 'video/webm' });
        const uploaded = await api.uploadFile(file);
        onVideoCreated({
          videoUrl: uploaded.url,
          title: `${activeCamera.label} · ${activeLighting.label}展示短片`,
          durationSec: Math.min(durationSec, 6),
          modelLabel: `展陈运镜短片 (${ratio})`,
          prompt: motionPrompt,
        });
        onNotify('已生成产品展示短视频并回写画布（已绑定原产品图对应关系）');
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        onNotify(`已导出 ${Math.min(durationSec, 6)}s 成品展示视频 (.WebM)`);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '视频录制导出失败，请重试');
    } finally {
      setRecording(false);
      setSavingToCanvas(false);
    }
  };

  const formatSec = (s: number) => `00:${String(Math.floor(s)).padStart(2, '0')}`;

  return (
    <div className="w-full grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      {/* Left: Full-Bleed Cinematic Video Preview Player */}
      <div className="xl:col-span-7 2xl:col-span-8 studio-card rounded-[22px] overflow-hidden">
        <div className="bg-[#141717] flex items-center justify-center p-4 min-h-[calc(100vh-270px)] relative">
          {cloudVideoUrl ? (
            <video
              src={cloudVideoUrl}
              controls
              autoPlay
              loop
              playsInline
              className="max-h-[calc(100vh-310px)] max-w-full rounded-xl shadow-2xl block"
            />
          ) : (
            <canvas
              ref={canvasRef}
              width={dims.w}
              height={dims.h}
              className="max-h-[calc(100vh-310px)] max-w-full rounded-xl shadow-2xl block"
            />
          )}
          <div className="absolute top-6 left-6 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/55 backdrop-blur-md text-[11px] text-white/90">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            {cloudVideoUrl ? `云端成片 · ${cloudModelLabel}` : `${activeCamera.label} · ${activeLighting.label}`}
          </div>
          <div className="absolute top-6 right-6 px-2.5 py-1 rounded-lg bg-black/55 backdrop-blur-md text-[11px] font-mono text-white/85">
            {ratio} · {durationSec}s
          </div>
        </div>

        {/* Video Transport Controls */}
        <div className="px-5 py-3.5 bg-[#FAF8F4] border-t border-[#1C1917]/[0.06] flex items-center gap-3">
          <button
            type="button"
            onClick={() => setPlaying((v) => !v)}
            className="w-8 h-8 rounded-full bg-[#135B56] hover:bg-[#0D4642] text-white flex items-center justify-center cursor-pointer shrink-0 transition-colors shadow-xs"
          >
            {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
          </button>
          <button
            type="button"
            title="从头重播"
            onClick={() => {
              timeRef.current = 0;
              setProgress(0);
              setPlaying(true);
            }}
            className="p-1.5 rounded-lg text-[#5C5954] hover:text-[#1A1816] hover:bg-[#EFECE5] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(progress * 100)}
            onChange={(e) => {
              const p = Number(e.target.value) / 100;
              timeRef.current = p * durationSec;
              setProgress(p);
            }}
            className="flex-1 studio-slider"
          />
          <span className="text-[11px] font-mono text-[#5C5954] shrink-0">
            {formatSec(progress * durationSec)} / {formatSec(durationSec)}
          </span>
        </div>
      </div>

      {/* Right: Director-Grade Camera (8) × Lighting (8) + Motion Script Controls */}
      <div className="xl:col-span-5 2xl:col-span-4 studio-card rounded-[22px] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-[#1A1816] flex items-center gap-1.5">
              <Film className="w-4 h-4 text-[#135B56]" />
              图生展示短视频导演台
            </h3>
            <p className="text-[11px] text-[#8C877E] mt-0.5">
              8 种运镜 × 8 种文博光影自由组合（64 种成片风格）
            </p>
          </div>
          <label className="inline-flex items-center gap-1.5 text-[11px] text-[#5C5954] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showCaption}
              onChange={(e) => setShowCaption(e.target.checked)}
              className="accent-[#135B56]"
            />
            落款字幕
          </label>
        </div>

        {/* Engine */}
        <div className="grid grid-cols-3 gap-1.5">
          {VIDEO_ENGINES.map((eng) => (
            <button
              key={eng.id}
              type="button"
              onClick={() => setEngine(eng.id)}
              className={`px-2 py-2 rounded-xl border text-center cursor-pointer transition-all ${
                engine === eng.id
                  ? 'border-[#135B56] bg-[#E9F3F1] text-[#135B56]'
                  : 'border-[#1C1917]/[0.08] text-[#5C5954] hover:bg-[#FAF8F4]'
              }`}
            >
              <div className="text-[11px] font-semibold leading-tight">{eng.label}</div>
              <div className="text-[10px] opacity-75 mt-0.5">{eng.desc}</div>
            </button>
          ))}
        </div>

        {/* 8 Camera Motions */}
        <div className="space-y-1.5">
          <div className="text-xs font-medium text-[#5C5954] flex items-center gap-1.5">
            <Video className="w-3.5 h-3.5 text-[#135B56]" /> 运镜方式（8 种）
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {CAMERA_PRESETS.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setCamera(c.id);
                  syncPromptFromSelection(c.id, lighting);
                }}
                className={`px-2 py-1.5 rounded-xl border text-left cursor-pointer transition-all ${
                  camera === c.id
                    ? 'border-[#135B56] bg-[#E9F3F1] text-[#135B56]'
                    : 'border-[#1C1917]/[0.08] bg-white text-[#5C5954] hover:border-[#135B56]/35'
                }`}
              >
                <div className="text-[11px] font-semibold truncate">{c.label}</div>
                <div className="text-[9.5px] opacity-70 truncate">{c.tag}</div>
              </button>
            ))}
          </div>
        </div>

        {/* 8 Cultural Lighting & Atmosphere */}
        <div className="space-y-1.5">
          <div className="text-xs font-medium text-[#5C5954] flex items-center gap-1.5">
            <Sun className="w-3.5 h-3.5 text-[#B08948]" /> 光影氛围（8 种）
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {LIGHTING_PRESETS.map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => {
                  setLighting(l.id);
                  syncPromptFromSelection(camera, l.id);
                }}
                className={`flex items-center gap-1.5 px-2 py-1.5 rounded-xl border text-left cursor-pointer transition-all ${
                  lighting === l.id
                    ? 'border-[#135B56] bg-[#E9F3F1] text-[#135B56]'
                    : 'border-[#1C1917]/[0.08] bg-white text-[#5C5954] hover:border-[#135B56]/35'
                }`}
              >
                <span
                  className="w-3 h-3 rounded-full shrink-0 border border-black/15"
                  style={{ backgroundColor: l.swatch }}
                />
                <span className="text-[11px] font-medium truncate">{l.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Intensity + Ratio + Duration */}
        <div className="grid grid-cols-12 gap-2.5 items-end">
          <div className="col-span-5">
            <div className="flex items-center justify-between text-[11px] text-[#5C5954] mb-1">
              <span className="inline-flex items-center gap-1">
                <SlidersHorizontal className="w-3 h-3" /> 运镜幅度
              </span>
              <span className="font-mono text-[#135B56] font-semibold">{intensity}%</span>
            </div>
            <input
              type="range"
              min={20}
              max={100}
              value={intensity}
              onChange={(e) => setIntensity(Number(e.target.value))}
              className="w-full studio-slider"
            />
          </div>
          <div className="col-span-4">
            <div className="text-[11px] font-medium text-[#5C5954] mb-1">画幅比例</div>
            <div className="grid grid-cols-4 gap-0.5 bg-[#EFECE5] p-0.5 rounded-lg">
              {(['16:9', '1:1', '3:4', '9:16'] as VideoRatio[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRatio(r)}
                  className={`py-1 rounded-md text-[9.5px] font-mono cursor-pointer ${
                    ratio === r ? 'bg-white text-[#1A1816] font-semibold shadow-2xs' : 'text-[#6E6A63]'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>
          <div className="col-span-3">
            <div className="text-[11px] font-medium text-[#5C5954] mb-1">时长</div>
            <div className="grid grid-cols-3 gap-0.5 bg-[#EFECE5] p-0.5 rounded-lg">
              {([5, 10, 15] as const).map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => {
                    setDurationSec(sec);
                    timeRef.current = 0;
                  }}
                  className={`py-1 rounded-md text-[10px] font-mono cursor-pointer ${
                    durationSec === sec ? 'bg-white text-[#1A1816] font-semibold shadow-2xs' : 'text-[#6E6A63]'
                  }`}
                >
                  {sec}s
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Custom Dynamic Motion Script */}
        <div className="space-y-1">
          <div className="text-[11px] font-medium text-[#5C5954]">动态运镜脚本 / 自定义提示词</div>
          <textarea
            rows={2}
            value={motionPrompt}
            onChange={(e) => setMotionPrompt(e.target.value)}
            placeholder="可自由补充镜头动作、光影变化或烟雾/水波等动态细节..."
            className="w-full px-3 py-2 rounded-xl border border-[#1C1917]/[0.1] bg-[#FCFBF8] text-[11px] leading-relaxed focus:outline-none focus:border-[#135B56] resize-none"
          />
        </div>

        {cloudStatusText && (
          <div className="rounded-xl bg-[#F4FAF8] border border-[#135B56]/20 px-3 py-2 text-[11px] text-[#135B56] space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate">{cloudStatusText}</span>
              {cloudSubmitting && <span className="font-mono shrink-0">{cloudProgress}%</span>}
            </div>
            {cloudSubmitting && (
              <div className="h-1.5 rounded-full bg-[#135B56]/15 overflow-hidden">
                <div
                  className="h-full bg-[#135B56] transition-all duration-500"
                  style={{ width: `${Math.max(8, cloudProgress)}%` }}
                />
              </div>
            )}
            {cloudVideoUrl && (
              <div className="flex items-center gap-2 pt-1">
                <a
                  href={cloudVideoUrl}
                  download={`${task.code}_云端展示短视频.mp4`}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-[#135B56]/30 text-[#135B56] font-medium hover:bg-[#E9F3F1]"
                >
                  <Download className="w-3 h-3" /> 下载成片 (.MP4)
                </a>
                {onVideoCreated && (
                  <button
                    type="button"
                    onClick={() => {
                      onVideoCreated({
                        videoUrl: cloudVideoUrl,
                        title: `AI 展示短片 · ${activeCamera.label}`,
                        durationSec,
                        modelLabel: cloudModelLabel || engine,
                        prompt: motionPrompt,
                      });
                      onNotify('已将云端 AI 视频回写画布并绑定原产品图对应关系');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#135B56] text-white font-medium hover:bg-[#0D4642] cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" /> 回写画布绑定原图
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        <div className="pt-2 border-t border-[#1C1917]/[0.06] grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={cloudSubmitting}
            onClick={() => void handleSubmitCloudVideo()}
            className="col-span-2 studio-btn-primary py-2.5 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {cloudSubmitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            {cloudSubmitting ? '云端 AI 视频渲染中（自动轮询进度）...' : '提交云端 AI 生成展示短视频（支持可灵/豆包/即梦）'}
          </button>

          {onVideoCreated ? (
            <button
              type="button"
              disabled={recording || savingToCanvas}
              onClick={() => void handleExportWebM(true)}
              className="py-2 rounded-xl bg-[#E9F3F1] hover:bg-[#D4EAE6] text-[#135B56] border border-[#135B56]/20 text-[11.5px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-55"
            >
              {savingToCanvas ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Film className="w-3.5 h-3.5" />}
              {savingToCanvas ? '录制回写中...' : '生成运镜短片回写画布'}
            </button>
          ) : (
            <button
              type="button"
              disabled={generating}
              onClick={handleGenerateVideo}
              className="py-2 rounded-xl bg-[#E9F3F1] hover:bg-[#D4EAE6] text-[#135B56] border border-[#135B56]/20 text-[11.5px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-55"
            >
              {generating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              {generating ? '刷新中...' : '刷新运镜预演'}
            </button>
          )}

          <button
            type="button"
            disabled={recording}
            onClick={() => void handleExportWebM(false)}
            className="py-2 rounded-xl bg-white border border-[#1C1917]/[0.12] hover:border-[#135B56] hover:text-[#135B56] text-[#1A1816] text-[11.5px] font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60"
          >
            {recording && !savingToCanvas ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            {recording && !savingToCanvas ? '正在导出...' : '下载展示视频 (.WebM)'}
          </button>
        </div>
      </div>
    </div>
  );
};
