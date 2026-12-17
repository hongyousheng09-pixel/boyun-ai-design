import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Loader2,
  Package,
  Plus,
  Printer,
  Sparkles,
  Trash2,
  Upload,
  AlertTriangle,
  ArrowRight,
} from 'lucide-react';
import type {
  DesignTask,
  ProofingCheckItem,
  ProofingSpec,
  ProofingSwatch,
  SampleRecord,
} from '../../types';
import { api } from '../../api';
import { StudioSelect } from '../StudioSelect';
import { triggerBlobDownload } from '../../utils/zipBuilder';

interface ProofingSpecPanelProps {
  task: DesignTask;
  masterImage: string;
  currentUserName: string;
  onUpdateTask: (updated: DesignTask) => void;
  onJumpToReviseWithFeedback: (feedback: string) => void;
  onNotify: (msg: string) => void;
}

const HEX_TO_PANTONE_HINTS: [string, string][] = [
  ['#7FA59B', 'Pantone 5565 C（龙泉粉青）'],
  ['#59B4A0', 'Pantone 563 C（碧青釉）'],
  ['#285E6B', 'Pantone 5473 C（矿物石青釉）'],
  ['#4B8370', 'Pantone 5555 C（松烟石绿釉）'],
  ['#C7A052', 'Pantone 871 C（泥金描线）'],
  ['#1E8EB5', 'Pantone 7690 C（石青亮釉）'],
  ['#146365', 'Pantone 5473 C（孔雀青）'],
  ['#B89352', 'Pantone 872 C（仿古鎏金）'],
  ['#C8A96E', 'Pantone 871 C（哑光烫金）'],
  ['#2B4C7E', 'Pantone 7687 C（黛蓝）'],
  ['#AE3143', 'Pantone 7420 C（胭脂朱红）'],
];

function inferPantone(hex: string, name: string): string {
  const upper = (hex || '').toUpperCase();
  const exact = HEX_TO_PANTONE_HINTS.find(([h]) => h === upper);
  if (exact) return exact[1];
  if (/金|铜|黄/.test(name)) return 'Pantone 871 C（仿古金属金）';
  if (/石青|天青|孔雀/.test(name)) return 'Pantone 5473 C（矿物石青釉）';
  if (/松烟|石绿|碧|翠|绿/.test(name)) return 'Pantone 5555 C（松烟石绿釉）';
  if (/青|瓷/.test(name)) return 'Pantone 5565 C（青瓷釉色）';
  if (/蓝|靛|黛/.test(name)) return 'Pantone 5405 C（黛蓝专色）';
  if (/红|朱|胭/.test(name)) return 'Pantone 7420 C（故宫朱红）';
  if (/白|米|宣/.test(name)) return 'Pantone Warm Gray 1 C（暖白）';
  return `专色参考（按 ${upper || '#555555'} 打实物色板确认）`;
}

function buildDefaultProofingSpec(task: DesignTask): ProofingSpec {
  const cat = `${task.category} ${task.title}`;
  const isJewelry = /饰品|耳坠|香囊|吊坠|书签/.test(cat);
  const isCeramic = /茶具|瓷|碗|杯/.test(cat);
  const isBox = /包装|礼盒|天地盖/.test(cat);

  const defaultSwatches: ProofingSwatch[] =
    task.consistency?.colorPalette?.length > 0
      ? task.consistency.colorPalette.map((c) => ({
          name: c.name,
          hex: c.hex,
          pantone: inferPantone(c.hex, c.name),
          note: 'D65 标准光源下对照实物色板确认',
        }))
      : [
          { name: '主色', hex: '#5B9A8B', pantone: 'Pantone 5565 C', note: '主体表面色' },
          { name: '点缀金', hex: '#B89352', pantone: 'Pantone 871 C', note: '勾线/烫金' },
        ];

  const defaultChecks: ProofingCheckItem[] = [
    { id: 'chk-dim', label: '尺寸、壁厚与装配公差已由结构/工业设计师人工核准', confirmed: false },
    { id: 'chk-color', label: '潘通（Pantone）色号与材质底色吃墨/釉面发色已核对', confirmed: false },
    { id: 'chk-craft', label: '电镀/烤漆/珐琅/烫金等表面工艺及边角防割倒角已确认', confirmed: false },
    { id: 'chk-pack', label: '包装刀模展开尺寸、EVA/卡纸内托防震及外箱箱麦已核对', confirmed: false },
    { id: 'chk-ip', label: '博物馆授权标识、版权字样及激光防伪落款位置已确认', confirmed: false },
  ];

  const latestVer = task.versions?.[0]?.version || 'v1.0';

  return {
    sku: `${task.code}-SKU01`,
    linkedFinalVersion: latestVer,
    dimensions: isJewelry
      ? '主体球径 24mm × 总长 58mm × 玉滴 12×8mm'
      : isCeramic
        ? '快客壶 108×92×118mm（220ml）；品茗杯 62×50mm（55ml ×2）'
        : isBox
          ? '天地盖外径 135×135×48mm；内置圆章直径 68mm × 厚度 6mm'
          : '产品主规格 68×68×4.5mm（详见 AI/CAD 正式三视图标注）',
    tolerance: isJewelry
      ? '金属花丝结构件 ±0.15mm；玉石配件 ±0.25mm'
      : isCeramic
        ? '陶瓷烧制收缩公差 ±1.5mm；盒盖套接间隙 0.8~1.2mm'
        : '金属/硬质件 ±0.15mm；纸盒/EVA 内托 ±0.5mm',
    materialSpec: task.materials?.length
      ? `${task.materials.join(' + ')}（符合 SGS 环保无铅无镍要求）`
      : '环保锌合金 / 龙泉青瓷 / 350g 艺术特种纸',
    surfaceFinish: isJewelry
      ? '古法鎏金电镀（厚镀 0.3μm 保色层）+ 局部手工镂空花丝 + 天然青玉抛光'
      : isCeramic
        ? '高温还原焰青釉 + 釉上描金山水纹 + 壶盖天然胡桃木钮'
        : '仿珐琅烤漆填釉（表面平齐打磨无气泡）+ 局部哑光烫金 + 背面激光刻馆标',
    structureNotes:
      task.constraints ||
      '核心纹样边缘清晰无毛刺，装配连接处经拉力/开合测试无松动，边缘统一做 R0.5 防割倒角。',
    packagingSpec:
      '单品内包装：1200g 灰板裱 150g 艺术特种纸天地盖 + 38度高密度黑/米白 EVA 模切内托（或缎面布衬）+ 5丝高透 OPP 保护袋；外箱：5层加硬 K=A 瓦楞纸箱，贴产品 SKU、数量与防潮易碎箱麦。',
    qcStandard:
      '1）D65 标准光源对色，ΔE≤1.5；2）表面无砂眼、划痕、气泡、露底及掉釉；3）配件开合/磁吸/嵌套顺畅；4）跌落与防潮包装检验合格。',
    targetDeliveryDate: task.dueDate || '下单后 10 个工作日内交首次样',
    pantoneSwatches: defaultSwatches,
    confirmedChecklist: defaultChecks,
    updatedAt: new Date().toISOString().slice(0, 10),
  };
}

export const ProofingSpecPanel: React.FC<ProofingSpecPanelProps> = ({
  task,
  masterImage,
  currentUserName,
  onUpdateTask,
  onJumpToReviseWithFeedback,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<'spec' | 'samples'>('spec');
  const [spec, setSpec] = useState<ProofingSpec>(() =>
    task.proofingSpec ? { ...task.proofingSpec } : buildDefaultProofingSpec(task)
  );
  const [generatingAi, setGeneratingAi] = useState(false);

  // Sample feedback form state
  const [sampleRound, setSampleRound] = useState<'首次打样' | '二次打样' | '终审样品'>('首次打样');
  const [sampleLinkedVersion, setSampleLinkedVersion] = useState(
    task.versions?.[0]?.version || spec.linkedFinalVersion || 'v1.0'
  );
  const [sampleFactory, setSampleFactory] = useState('');
  const [sampleColorCheck, setSampleColorCheck] = useState<'合格' | '有色差'>('有色差');
  const [sampleStructureCheck, setSampleStructureCheck] = useState<'合格' | '需调整'>('合格');
  const [sampleCraftCheck, setSampleCraftCheck] = useState<'合格' | '有瑕疵'>('合格');
  const [sampleStatus, setSampleStatus] = useState<'需修改' | '已确认'>('需修改');
  const [sampleFeedback, setSampleFeedback] = useState('');
  const [samplePhotoUrl, setSamplePhotoUrl] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const samples = task.sampleRecords || [];
  const confirmedCount = spec.confirmedChecklist.filter((c) => c.confirmed).length;
  const allConfirmed = confirmedCount === spec.confirmedChecklist.length;

  const versionOptions = useMemo(() => {
    const base = (task.versions || []).map((v) => ({
      value: v.version,
      label: `${v.version} · ${v.title}`,
    }));
    if (base.length === 0) {
      base.push({ value: 'v1.0', label: 'v1.0 · 当前主方案定稿' });
    }
    return base;
  }, [task.versions]);

  const persistSpec = (next: ProofingSpec, toast?: string) => {
    const stamped = { ...next, updatedAt: new Date().toISOString().slice(0, 16).replace('T', ' ') };
    setSpec(stamped);
    onUpdateTask({ ...task, proofingSpec: stamped });
    if (toast) onNotify(toast);
  };

  const handleAiGenerateSpec = async () => {
    setGeneratingAi(true);
    try {
      const fresh = buildDefaultProofingSpec(task);
      // Try enriching via live AI gateway if configured
      try {
        const res = await api.aiChat({
          taskId: task.id,
          taskTitle: task.title,
          museum: task.museum,
          artifactName: task.artifactName,
          dynasty: task.dynasty,
          category: task.category,
          messages: [
            {
              role: 'user',
              content: `请用一句简明专业的工艺技术要点，总结文创产品「${task.title}」（品类：${task.category}，材质：${task.materials.join('、')}，约束：${task.constraints}）在工厂首次打样时最需要注意的尺寸公差、色差与表面工艺控制要点。`,
            },
          ],
        });
        if (res.reply && res.executionMode === 'live') {
          fresh.structureNotes = res.reply.slice(0, 260);
        }
      } catch {
        // offline template already populated cleanly
      }
      persistSpec(fresh, '已根据项目定稿与主色卡自动生成标准打样说明单，请逐项人工核准技术参数');
    } finally {
      setGeneratingAi(false);
    }
  };

  const handleToggleChecklist = (id: string) => {
    const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
    const next: ProofingSpec = {
      ...spec,
      confirmedChecklist: spec.confirmedChecklist.map((c) =>
        c.id === id
          ? {
              ...c,
              confirmed: !c.confirmed,
              confirmedBy: !c.confirmed ? currentUserName : undefined,
              confirmedAt: !c.confirmed ? now : undefined,
            }
          : c
      ),
    };
    persistSpec(next);
  };

  const handleExportPrintableTechPack = () => {
    const safe = (s: string) =>
      String(s || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    const swatchRows = spec.pantoneSwatches
      .map(
        (sw) => `
      <tr>
        <td><span style="display:inline-block;width:16px;height:16px;border-radius:4px;background:${safe(sw.hex)};border:1px solid #ccc;vertical-align:middle;margin-right:8px;"></span>${safe(sw.name)}</td>
        <td><code>${safe(sw.hex)}</code></td>
        <td><strong>${safe(sw.pantone)}</strong></td>
        <td>${safe(sw.note || '')}</td>
      </tr>`
      )
      .join('');
    const checkRows = spec.confirmedChecklist
      .map(
        (c) => `
      <tr>
        <td>${c.confirmed ? '☑ 已确认' : '☐ 待核准'}</td>
        <td>${safe(c.label)}</td>
        <td>${safe(c.confirmedBy || '—')}</td>
        <td>${safe(c.confirmedAt || '—')}</td>
      </tr>`
      )
      .join('');
    const sampleRows = samples.length
      ? samples
          .map(
            (s) => `
        <tr>
          <td><strong>${safe(s.round)}</strong></td>
          <td>${safe(s.linkedVersion)}</td>
          <td>色彩:${safe(s.colorCheck || '—')} / 结构:${safe(s.structureCheck || '—')} / 工艺:${safe(s.craftCheck || '—')}</td>
          <td>${safe(s.feedback)}</td>
          <td>${safe(s.status)}（${safe(s.createdAt)}）</td>
        </tr>`
          )
          .join('')
      : '<tr><td colspan="5" style="text-align:center;color:#888;">暂无工厂实样反馈记录</td></tr>';

    const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>文创产品打样工艺单 · ${safe(task.title)}</title>
<style>
  body { font-family: "Microsoft YaHei", "PingFang SC", sans-serif; color: #171717; margin: 0; padding: 28px; background: #fff; font-size: 13px; line-height: 1.6; }
  .sheet { max-width: 860px; margin: 0 auto; border: 1px solid #d4d4d8; padding: 28px 32px; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  .sub { color: #6b7280; font-size: 12px; margin-bottom: 18px; }
  h2 { font-size: 14px; margin: 20px 0 8px; padding-left: 8px; border-left: 3px solid #135B56; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
  th, td { border: 1px solid #e4e4e7; padding: 7px 10px; text-align: left; vertical-align: top; }
  th { background: #f8f8fa; font-weight: 600; width: 18%; }
  .imgs { display: flex; gap: 16px; margin: 10px 0 14px; }
  .imgs figure { margin: 0; flex: 1; border: 1px solid #e4e4e7; padding: 8px; text-align: center; }
  .imgs img { max-width: 100%; max-height: 220px; object-fit: contain; }
  .imgs figcaption { font-size: 11px; color: #6b7280; margin-top: 6px; }
  .warn { background: #fffbeb; border: 1px solid #fde68a; padding: 8px 12px; font-size: 12px; color: #92400e; margin-top: 10px; }
  .sign { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-top: 22px; padding-top: 14px; border-top: 1px dashed #d4d4d8; }
  @media print { body { padding: 0; } .sheet { border: none; } }
</style>
</head>
<body>
<div class="sheet">
  <h1>博韵云创 · 文创产品打样工艺说明单（Tech Pack）</h1>
  <div class="sub">项目编号：${safe(task.code)} ｜ SKU：${safe(spec.sku)} ｜ 关联定稿版本：<strong>${safe(spec.linkedFinalVersion)}</strong> ｜ 授权来源：${safe(task.museum)} · ${safe(task.artifactName)}</div>

  <div class="imgs">
    <figure><img src="${safe(masterImage)}" alt="定稿图" /><figcaption>定稿产品图（${safe(spec.linkedFinalVersion)}）</figcaption></figure>
    ${task.multiviewImage ? `<figure><img src="${safe(task.multiviewImage)}" alt="三视图" /><figcaption>同源三视图参考</figcaption></figure>` : ''}
    ${task.packagingImage ? `<figure><img src="${safe(task.packagingImage)}" alt="包装图" /><figcaption>包装礼盒参考</figcaption></figure>` : ''}
  </div>

  <h2>一、尺寸公差与材质工艺要求</h2>
  <table>
    <tr><th>产品名称</th><td>${safe(task.title)}</td><th>要求交样周期</th><td>${safe(spec.targetDeliveryDate)}</td></tr>
    <tr><th>整体尺寸</th><td>${safe(spec.dimensions)}</td><th>允许公差</th><td>${safe(spec.tolerance)}</td></tr>
    <tr><th>主体材质</th><td colspan="3">${safe(spec.materialSpec)}</td></tr>
    <tr><th>表面工艺</th><td colspan="3">${safe(spec.surfaceFinish)}</td></tr>
    <tr><th>结构与安全</th><td colspan="3">${safe(spec.structureNotes)}</td></tr>
    <tr><th>包装与内托</th><td colspan="3">${safe(spec.packagingSpec)}</td></tr>
    <tr><th>质检验收标准</th><td colspan="3">${safe(spec.qcStandard)}</td></tr>
  </table>

  <h2>二、潘通专色与对色规范（D65 标准光源）</h2>
  <table>
    <tr><th>色名</th><th>RGB 色值</th><th>指定 Pantone 色号</th><th>工艺说明</th></tr>
    ${swatchRows}
  </table>

  <h2>三、技术要求人工确认留痕（${confirmedCount}/${spec.confirmedChecklist.length} 已核准）</h2>
  <table>
    <tr><th style="width:14%">状态</th><th>人工核验项</th><th style="width:14%">确认人</th><th style="width:18%">确认时间</th></tr>
    ${checkRows}
  </table>

  <h2>四、工厂打样实物反馈与版本关联</h2>
  <table>
    <tr><th style="width:13%">批次</th><th style="width:12%">关联定稿</th><th style="width:24%">三项核验</th><th>修改反馈</th><th style="width:16%">判定结果</th></tr>
    ${sampleRows}
  </table>

  <div class="warn">能力边界说明：AI 辅助生成之示意图与初始参数仅供参考，最终工程尺寸、公差、模具结构与包装刀模以设计师人工确认签核版本及附件 AI/CAD 工程图纸为准。</div>

  <div class="sign">
    <div>甲方（设计/品牌方）签核：________________　日期：____年__月__日</div>
    <div>乙方（工厂/承制方）确认：________________　日期：____年__月__日</div>
  </div>
</div>
</body>
</html>`;

    const safeName = `${task.code}_${spec.linkedFinalVersion}_文创打样工艺单.html`.replace(/[\\/:*?"<>|]/g, '_');
    triggerBlobDownload(new Blob([html], { type: 'text/html;charset=utf-8' }), safeName);
    onNotify(`已导出 A4 打印级《文创打样工艺单》：${safeName}（浏览器打开可直接打印或另存 PDF）`);
  };

  const handleUploadSamplePhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      let finalUrl = dataUrl;
      try {
        const up = await api.uploadDataUrl(dataUrl, 'sample');
        finalUrl = up.url;
      } catch {
        // fallback local dataUrl
      }
      setSamplePhotoUrl(finalUrl);
      setUploadingPhoto(false);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleAddSampleRecord = () => {
    if (!sampleFeedback.trim()) {
      onNotify('请填写样品核验反馈或修改意见');
      return;
    }
    const rec: SampleRecord = {
      id: `smp-${Date.now()}`,
      round: sampleRound,
      photoUrl: samplePhotoUrl || undefined,
      feedback: sampleFeedback.trim(),
      status: sampleStatus,
      linkedVersion: sampleLinkedVersion,
      colorCheck: sampleColorCheck,
      structureCheck: sampleStructureCheck,
      craftCheck: sampleCraftCheck,
      factoryName: sampleFactory.trim() || undefined,
      confirmedBy: currentUserName,
      createdAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
    };
    onUpdateTask({ ...task, sampleRecords: [rec, ...samples] });
    setSampleFeedback('');
    setSamplePhotoUrl('');
    onNotify(`已登记「${sampleRound}」记录并关联至定稿版本 ${sampleLinkedVersion}`);
  };

  const handleDeleteSample = (id: string) => {
    onUpdateTask({ ...task, sampleRecords: samples.filter((s) => s.id !== id) });
    onNotify('已删除该条样品记录');
  };

  return (
    <div className="space-y-4">
      {/* Header Strip */}
      <div className="rounded-2xl bg-white border border-black/[0.08] p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[14px] font-semibold text-[#171717] flex items-center gap-2">
            <ClipboardCheck className="w-4 h-4 text-[#2563EB]" />
            打样工艺说明单 & 实物样品反馈追踪
          </div>
          <p className="text-[12px] text-[#6B7280] mt-0.5">
            AI 辅助生成标准工艺单，由设计师逐项人工确认尺寸、公差、潘通色号与包装规范，并关联首次/二次实物样品反馈。
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex bg-[#F4F4F5] p-0.5 rounded-xl text-[12px]">
            <button
              type="button"
              onClick={() => setSubTab('spec')}
              className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                subTab === 'spec' ? 'bg-white text-[#171717] font-medium shadow-xs' : 'text-[#6B7280]'
              }`}
            >
              打样工艺单（{confirmedCount}/{spec.confirmedChecklist.length} 已核）
            </button>
            <button
              type="button"
              onClick={() => setSubTab('samples')}
              className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                subTab === 'samples' ? 'bg-white text-[#171717] font-medium shadow-xs' : 'text-[#6B7280]'
              }`}
            >
              首样/二样实物对照（{samples.length}）
            </button>
          </div>
          <button
            type="button"
            onClick={handleExportPrintableTechPack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#171717] hover:bg-[#333333] text-white text-[12px] font-medium cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            导出 A4 打样单
          </button>
        </div>
      </div>

      {subTab === 'spec' ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          {/* LEFT: Structured Tech Pack Form */}
          <div className="xl:col-span-8 rounded-2xl bg-white border border-black/[0.08] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-black/[0.06]">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#6B7280]" />
                <span className="text-[13px] font-semibold text-[#171717]">
                  生产打样技术要求（Tech Pack）
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={generatingAi}
                  onClick={handleAiGenerateSpec}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EFF6FF] hover:bg-[#DBEAFE] text-[#2563EB] text-[12px] font-medium cursor-pointer disabled:opacity-50"
                >
                  {generatingAi ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                  AI 辅助生成打样说明
                </button>
                <button
                  type="button"
                  onClick={() => persistSpec(spec, '打样工艺单已保存至数据库')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F4F4F5] hover:bg-[#E5E7EB] text-[#171717] text-[12px] font-medium cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  保存工艺单
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[12px]">
              <label className="space-y-1">
                <span className="text-[#6B7280]">产品编号（SKU）</span>
                <input
                  value={spec.sku}
                  onChange={(e) => setSpec({ ...spec, sku: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-xl bg-[#FAFAFB] border border-black/[0.09] outline-none focus:bg-white focus:border-[#2563EB]"
                />
              </label>
              <div className="space-y-1">
                <span className="text-[#6B7280] block">关联定稿版本</span>
                <StudioSelect
                  size="sm"
                  value={spec.linkedFinalVersion}
                  onChange={(v) => setSpec({ ...spec, linkedFinalVersion: v })}
                  options={versionOptions}
                />
              </div>
              <label className="space-y-1">
                <span className="text-[#6B7280]">要求交样日期 / 周期</span>
                <input
                  value={spec.targetDeliveryDate}
                  onChange={(e) => setSpec({ ...spec, targetDeliveryDate: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-xl bg-[#FAFAFB] border border-black/[0.09] outline-none focus:bg-white focus:border-[#2563EB]"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12px]">
              <label className="space-y-1">
                <span className="text-[#6B7280]">整体尺寸标注（mm）</span>
                <input
                  value={spec.dimensions}
                  onChange={(e) => setSpec({ ...spec, dimensions: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-xl bg-[#FAFAFB] border border-black/[0.09] outline-none focus:bg-white focus:border-[#2563EB]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#6B7280]">允许尺寸公差范围</span>
                <input
                  value={spec.tolerance}
                  onChange={(e) => setSpec({ ...spec, tolerance: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-xl bg-[#FAFAFB] border border-black/[0.09] outline-none focus:bg-white focus:border-[#2563EB]"
                />
              </label>
            </div>

            <div className="space-y-3 text-[12px]">
              <label className="block space-y-1">
                <span className="text-[#6B7280]">主体材质与环保要求</span>
                <input
                  value={spec.materialSpec}
                  onChange={(e) => setSpec({ ...spec, materialSpec: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-xl bg-[#FAFAFB] border border-black/[0.09] outline-none focus:bg-white focus:border-[#2563EB]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[#6B7280]">表面工艺要求（电镀 / 烤漆 / 珐琅 / 釉色 / 烫金 / 滴胶）</span>
                <textarea
                  rows={2}
                  value={spec.surfaceFinish}
                  onChange={(e) => setSpec({ ...spec, surfaceFinish: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-[#FAFAFB] border border-black/[0.09] outline-none focus:bg-white focus:border-[#2563EB] resize-none"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[#6B7280]">结构装配与安全倒角说明</span>
                <textarea
                  rows={2}
                  value={spec.structureNotes}
                  onChange={(e) => setSpec({ ...spec, structureNotes: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-[#FAFAFB] border border-black/[0.09] outline-none focus:bg-white focus:border-[#2563EB] resize-none"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[#6B7280]">单品内包装（内托 / 刀模）与外箱运输要求</span>
                <textarea
                  rows={2}
                  value={spec.packagingSpec}
                  onChange={(e) => setSpec({ ...spec, packagingSpec: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-[#FAFAFB] border border-black/[0.09] outline-none focus:bg-white focus:border-[#2563EB] resize-none"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[#6B7280]">质检验收与对色标准</span>
                <textarea
                  rows={2}
                  value={spec.qcStandard}
                  onChange={(e) => setSpec({ ...spec, qcStandard: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-[#FAFAFB] border border-black/[0.09] outline-none focus:bg-white focus:border-[#2563EB] resize-none"
                />
              </label>
            </div>

            {/* Pantone Swatch Table */}
            <div className="pt-2 border-t border-black/[0.06] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-semibold text-[#171717]">
                  潘通色号（Pantone C/U）对色表
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setSpec({
                      ...spec,
                      pantoneSwatches: [
                        ...spec.pantoneSwatches,
                        { name: '新增专色', hex: '#2B4C7E', pantone: 'Pantone 5405 C', note: 'D65对色' },
                      ],
                    })
                  }
                  className="inline-flex items-center gap-1 text-[11.5px] text-[#2563EB] hover:underline cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  添加色号
                </button>
              </div>
              <div className="space-y-1.5">
                {spec.pantoneSwatches.map((sw, idx) => (
                  <div
                    key={`${sw.name}-${idx}`}
                    className="grid grid-cols-12 gap-2 items-center bg-[#FAFAFB] p-2 rounded-xl border border-black/[0.06] text-[11.5px]"
                  >
                    <div className="col-span-3 flex items-center gap-1.5">
                      <input
                        type="color"
                        value={sw.hex}
                        onChange={(e) => {
                          const next = [...spec.pantoneSwatches];
                          next[idx] = { ...sw, hex: e.target.value };
                          setSpec({ ...spec, pantoneSwatches: next });
                        }}
                        className="w-6 h-6 rounded border border-black/[0.12] shrink-0 cursor-pointer"
                      />
                      <input
                        value={sw.name}
                        onChange={(e) => {
                          const next = [...spec.pantoneSwatches];
                          next[idx] = { ...sw, name: e.target.value };
                          setSpec({ ...spec, pantoneSwatches: next });
                        }}
                        className="w-full bg-white px-2 py-1 rounded-lg border border-black/[0.08] outline-none"
                      />
                    </div>
                    <input
                      value={sw.pantone}
                      onChange={(e) => {
                        const next = [...spec.pantoneSwatches];
                        next[idx] = { ...sw, pantone: e.target.value };
                        setSpec({ ...spec, pantoneSwatches: next });
                      }}
                      className="col-span-4 bg-white px-2 py-1 rounded-lg border border-black/[0.08] outline-none font-mono"
                    />
                    <input
                      value={sw.note || ''}
                      onChange={(e) => {
                        const next = [...spec.pantoneSwatches];
                        next[idx] = { ...sw, note: e.target.value };
                        setSpec({ ...spec, pantoneSwatches: next });
                      }}
                      placeholder="工艺部位说明"
                      className="col-span-4 bg-white px-2 py-1 rounded-lg border border-black/[0.08] outline-none"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setSpec({
                          ...spec,
                          pantoneSwatches: spec.pantoneSwatches.filter((_, i) => i !== idx),
                        })
                      }
                      className="col-span-1 text-[#9CA3AF] hover:text-red-500 flex justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* RIGHT: Human Confirmation Checklist + Linked Final Preview */}
          <div className="xl:col-span-4 space-y-4">
            <div className="rounded-2xl bg-white border border-black/[0.08] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-semibold text-[#171717]">
                  绑定定稿版本（{spec.linkedFinalVersion}）
                </span>
                <span className="text-[11px] text-[#6B7280]">{task.code}</span>
              </div>
              <div className="aspect-[4/3] rounded-xl overflow-hidden bg-[#F7F7F8] border border-black/[0.07]">
                <img src={masterImage} alt="定稿主图" className="w-full h-full object-contain" />
              </div>
              <div className="text-[11px] text-[#6B7280] leading-relaxed">
                发厂打样时请一并附带导出之 300DPI 分层 PSD 与矢量标注三视图（AI/SVG）。
              </div>
            </div>

            <div className="rounded-2xl bg-white border border-black/[0.08] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-semibold text-[#171717]">
                  人工确认技术要求清单
                </span>
                <span
                  className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${
                    allConfirmed
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-amber-50 text-amber-700'
                  }`}
                >
                  {allConfirmed ? '已全部核准' : `待确认 ${spec.confirmedChecklist.length - confirmedCount} 项`}
                </span>
              </div>
              <p className="text-[11px] text-[#6B7280] leading-relaxed">
                依据需求说明书能力边界：工程尺寸、公差、包装刀模及工艺参数须由设计师逐项人工勾选确认后方可发厂。
              </p>

              <div className="space-y-2">
                {spec.confirmedChecklist.map((item) => (
                  <label
                    key={item.id}
                    className={`flex items-start gap-2.5 p-2.5 rounded-xl border transition-colors cursor-pointer ${
                      item.confirmed
                        ? 'bg-emerald-50/40 border-emerald-200/80'
                        : 'bg-[#FAFAFB] border-black/[0.07] hover:border-black/[0.15]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={item.confirmed}
                      onChange={() => handleToggleChecklist(item.id)}
                      className="mt-0.5 accent-[#2563EB] cursor-pointer"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="text-[12px] text-[#171717] leading-snug">{item.label}</div>
                      {item.confirmed && (
                        <div className="text-[10.5px] text-emerald-700 mt-1">
                          ✓ {item.confirmedBy} 已核准 · {item.confirmedAt}
                        </div>
                      )}
                    </div>
                  </label>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* ==================== TAB B: FIRST/SECOND PROOFING SAMPLES & SIDE-BY-SIDE COMPARISON ==================== */
        <div className="space-y-4">
          {/* Add New Sample Feedback Form */}
          <div className="rounded-2xl bg-white border border-black/[0.08] p-5 space-y-4">
            <div className="text-[13px] font-semibold text-[#171717] flex items-center gap-2">
              <Package className="w-4 h-4 text-[#2563EB]" />
              登记工厂打样实物与反馈（关联定稿版本）
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-[12px]">
              <div className="space-y-1">
                <span className="text-[#6B7280] block">打样批次</span>
                <StudioSelect
                  size="sm"
                  value={sampleRound}
                  onChange={(v) => setSampleRound(v as SampleRecord['round'])}
                  options={[
                    { value: '首次打样', label: '首次打样（初样）' },
                    { value: '二次打样', label: '二次打样（修整样）' },
                    { value: '终审样品', label: '终审样品（封样）' },
                  ]}
                />
              </div>
              <div className="space-y-1">
                <span className="text-[#6B7280] block">关联定稿版本</span>
                <StudioSelect
                  size="sm"
                  value={sampleLinkedVersion}
                  onChange={setSampleLinkedVersion}
                  options={versionOptions}
                />
              </div>
              <label className="space-y-1">
                <span className="text-[#6B7280]">承制工厂 / 供应商（选填）</span>
                <input
                  value={sampleFactory}
                  onChange={(e) => setSampleFactory(e.target.value)}
                  placeholder="例如：景德镇窑厂 / 义乌五金厂"
                  className="w-full px-3 py-1.5 rounded-xl bg-[#FAFAFB] border border-black/[0.09] outline-none focus:bg-white focus:border-[#2563EB]"
                />
              </label>
              <div className="space-y-1">
                <span className="text-[#6B7280] block">本轮判定结论</span>
                <StudioSelect
                  size="sm"
                  value={sampleStatus}
                  onChange={(v) => setSampleStatus(v as '需修改' | '已确认')}
                  options={[
                    { value: '需修改', label: '需修改（退回改图/二次打样）' },
                    { value: '已确认', label: '终审通过（封样留存）' },
                  ]}
                />
              </div>
            </div>

            {/* 3 Standard QC Dimension Checks */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[12px]">
              <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#FAFAFB] border border-black/[0.07]">
                <span className="text-[#4B5563]">D65 对色评估</span>
                <div className="inline-flex gap-1">
                  {(['合格', '有色差'] as const).map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setSampleColorCheck(v)}
                      className={`px-2 py-0.5 rounded-md text-[11px] cursor-pointer ${
                        sampleColorCheck === v
                          ? v === '合格'
                            ? 'bg-emerald-600 text-white'
                            : 'bg-amber-600 text-white'
                          : 'bg-white text-[#6B7280]'
                      }`}
                    >
                      {v}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#FAFAFB] border border-black/[0.07]">
                <span className="text-[#4B5563]">尺寸与结构装配</span>
                <div className="inline-flex gap-1">
                  {(['合格', '需调整'] as const).map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setSampleStructureCheck(v)}
                      className={`px-2 py-0.5 rounded-md text-[11px] cursor-pointer ${
                        sampleStructureCheck === v
                          ? v === '合格'
                            ? 'bg-emerald-600 text-white'
                            : 'bg-amber-600 text-white'
                          : 'bg-white text-[#6B7280]'
                      }`}
                    >
                      {v}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#FAFAFB] border border-black/[0.07]">
                <span className="text-[#4B5563]">表面工艺与细节</span>
                <div className="inline-flex gap-1">
                  {(['合格', '有瑕疵'] as const).map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setSampleCraftCheck(v)}
                      className={`px-2 py-0.5 rounded-md text-[11px] cursor-pointer ${
                        sampleCraftCheck === v
                          ? v === '合格'
                            ? 'bg-emerald-600 text-white'
                            : 'bg-amber-600 text-white'
                          : 'bg-white text-[#6B7280]'
                      }`}
                    >
                      {v}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
              <div className="md:col-span-4">
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={handleUploadSamplePhoto}
                />
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  className="w-full h-28 rounded-xl border border-dashed border-black/[0.18] bg-[#FAFAFB] hover:border-[#2563EB] flex flex-col items-center justify-center gap-1.5 overflow-hidden cursor-pointer"
                >
                  {uploadingPhoto ? (
                    <Loader2 className="w-5 h-5 animate-spin text-[#2563EB]" />
                  ) : samplePhotoUrl ? (
                    <img src={samplePhotoUrl} alt="实物样品" className="w-full h-full object-contain" />
                  ) : (
                    <>
                      <Upload className="w-4 h-4 text-[#6B7280]" />
                      <span className="text-[11.5px] text-[#6B7280]">上传工厂实物样品照片</span>
                    </>
                  )}
                </button>
              </div>
              <div className="md:col-span-8 space-y-2.5">
                <textarea
                  rows={3}
                  value={sampleFeedback}
                  onChange={(e) => setSampleFeedback(e.target.value)}
                  placeholder="记录具体样品偏差与修改要求，例如：1. 主体釉色较定稿偏暗 15%，需参照 Pantone 5565 C 提亮；2. 盖口间隙偏松 0.3mm，需微调模具公差；3. 礼盒烫金 LOGO 上移 2mm..."
                  className="w-full px-3 py-2 rounded-xl bg-[#FAFAFB] border border-black/[0.09] text-[12.5px] outline-none focus:bg-white focus:border-[#2563EB] resize-none"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleAddSampleRecord}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[#171717] hover:bg-[#333333] text-white text-[12px] font-medium cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    登记样品记录并关联定稿
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Side-by-Side Sample History List */}
          <div className="space-y-3">
            {samples.length === 0 ? (
              <div className="rounded-2xl bg-white border border-black/[0.08] py-12 text-center space-y-1.5">
                <div className="text-[13px] font-medium text-[#171717]">暂无工厂实物样品记录</div>
                <p className="text-[12px] text-[#9CA3AF]">
                  工厂寄回首次或二次样品后，在上方上传实拍照片并记录色差/结构反馈，即可与定稿图并排对照存档。
                </p>
              </div>
            ) : (
              samples.map((rec) => (
                <div
                  key={rec.id}
                  className="rounded-2xl bg-white border border-black/[0.08] p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold bg-[#F4F4F5] text-[#171717]">
                        {rec.round}
                      </span>
                      <span className="text-[11.5px] text-[#2563EB] bg-[#EFF6FF] px-2 py-0.5 rounded-md font-mono">
                        关联定稿 {rec.linkedVersion}
                      </span>
                      {rec.factoryName && (
                        <span className="text-[11.5px] text-[#6B7280]">{rec.factoryName}</span>
                      )}
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium ${
                          rec.status === '已确认'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {rec.status === '已确认' ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : (
                          <AlertTriangle className="w-3 h-3" />
                        )}
                        {rec.status}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-[#9CA3AF]">
                      <span>{rec.confirmedBy || currentUserName} · {rec.createdAt}</span>
                      <button
                        type="button"
                        onClick={() => handleDeleteSample(rec.id)}
                        className="text-[#9CA3AF] hover:text-red-500 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Side-by-side Design Final vs Real Factory Sample Photo */}
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                    <div className="md:col-span-6 grid grid-cols-2 gap-2">
                      <div className="rounded-xl bg-[#FAFAFB] border border-black/[0.07] p-2 space-y-1">
                        <div className="aspect-[4/3] rounded-lg overflow-hidden bg-white">
                          <img src={masterImage} alt="定稿图" className="w-full h-full object-contain" />
                        </div>
                        <div className="text-[10.5px] text-[#6B7280] text-center">
                          定稿设计图（{rec.linkedVersion}）
                        </div>
                      </div>
                      <div className="rounded-xl bg-[#FAFAFB] border border-black/[0.07] p-2 space-y-1">
                        <div className="aspect-[4/3] rounded-lg overflow-hidden bg-white flex items-center justify-center">
                          {rec.photoUrl ? (
                            <img src={rec.photoUrl} alt="实物样品" className="w-full h-full object-contain" />
                          ) : (
                            <span className="text-[11px] text-[#9CA3AF]">未附样品实拍</span>
                          )}
                        </div>
                        <div className="text-[10.5px] text-[#6B7280] text-center">
                          {rec.round}实物实拍
                        </div>
                      </div>
                    </div>

                    <div className="md:col-span-6 space-y-2.5">
                      <div className="flex flex-wrap gap-1.5 text-[11px]">
                        {rec.colorCheck && (
                          <span className="px-2 py-0.5 rounded-md bg-[#F4F4F5] text-[#374151]">
                            对色：{rec.colorCheck}
                          </span>
                        )}
                        {rec.structureCheck && (
                          <span className="px-2 py-0.5 rounded-md bg-[#F4F4F5] text-[#374151]">
                            结构：{rec.structureCheck}
                          </span>
                        )}
                        {rec.craftCheck && (
                          <span className="px-2 py-0.5 rounded-md bg-[#F4F4F5] text-[#374151]">
                            工艺：{rec.craftCheck}
                          </span>
                        )}
                      </div>
                      <p className="text-[12.5px] text-[#262626] leading-relaxed whitespace-pre-wrap">
                        {rec.feedback}
                      </p>
                      {rec.status === '需修改' && (
                        <button
                          type="button"
                          onClick={() => onJumpToReviseWithFeedback(`[${rec.round}样品返工] ${rec.feedback}`)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EFF6FF] hover:bg-[#DBEAFE] text-[#2563EB] text-[12px] font-medium cursor-pointer"
                        >
                          带回工作台按此样品意见改图
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
