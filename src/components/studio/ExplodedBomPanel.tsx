import React, { useEffect, useState } from 'react';
import {
  Layers,
  Plus,
  Pencil,
  Trash2,
  Download,
  Check,
  X,
} from 'lucide-react';
import type { DesignTask } from '../../types';

interface BomComponent {
  id: string;
  name: string;
  material: string;
  spec: string;
  finish: string;
  colorHex: string;
}

interface ExplodedBomPanelProps {
  task: DesignTask;
  masterImage: string;
  onNotify: (msg: string) => void;
}

const getDefaultBom = (task: DesignTask): BomComponent[] => {
  if (task.category.includes('饰品') || task.title.includes('香囊')) {
    return [
      {
        id: 'bom-1',
        name: '01 外层镂空花丝球壳',
        material: '925 纯银胎体',
        spec: '直径 16mm · 丝径 0.4mm',
        finish: '古法哑光 18K 鎏金',
        colorHex: '#C8A253',
      },
      {
        id: 'bom-2',
        name: '02 内层葡萄花鸟纹衬托',
        material: '黄铜蚀刻精雕',
        spec: '壁厚 0.8mm · 双向卡扣',
        finish: '拉丝做旧防氧化封釉',
        colorHex: '#9C7B3B',
      },
      {
        id: 'bom-3',
        name: '03 底部悬垂青白玉珠',
        material: '天然和田青白玉',
        spec: '直径 6mm · 0.9mm 通孔',
        finish: '手工柔光抛光',
        colorHex: '#CFE0D9',
      },
      {
        id: 'bom-4',
        name: '04 防过敏耳钩与连接环',
        material: 'S925 纯银针',
        spec: '线径 0.75mm · 激光焊口',
        finish: '真空电镀保色',
        colorHex: '#E0C782',
      },
    ];
  }
  if (task.category.includes('礼盒') || task.title.includes('礼盒')) {
    return [
      {
        id: 'bom-1',
        name: '01 天地盖外盒顶面',
        material: '150g 青瓷色压纹特种纸',
        spec: '185 × 185 × 48mm',
        finish: '凹凸压纹 + 哑光烫金题字',
        colorHex: '#6F9B94',
      },
      {
        id: 'bom-2',
        name: '02 盒身承重灰板骨架',
        material: '1200g 双灰工业纸板',
        spec: '壁厚 2.0mm · 90° V 槽包边',
        finish: '环保白乳胶满贴裱糊',
        colorHex: '#9CA3AF',
      },
      {
        id: 'bom-3',
        name: '03 丝绸定制内托槽',
        material: '高密度 EVA + 米白真丝缎',
        spec: '开槽公差 ±0.3mm',
        finish: '激光精切贴合',
        colorHex: '#EDE6D6',
      },
      {
        id: 'bom-4',
        name: '04 馆藏文创说明折页',
        material: '180g 暖白超感艺术纸',
        spec: '160 × 160mm 对折',
        finish: '四色精印 + 朱砂专色印章',
        colorHex: '#B84A3E',
      },
    ];
  }
  if (/瓶|瓷|茶具|壶|杯|摆件|陶瓷/.test(`${task.category} ${task.title} ${task.artifactName}`)) {
    const p0 = task.consistency?.colorPalette?.[0]?.hex || '#2E4C80';
    const p1 = task.consistency?.colorPalette?.[1]?.hex || '#EAE6DC';
    const p2 = task.consistency?.colorPalette?.[2]?.hex || '#B84A3E';
    const mats = task.materials?.length ? task.materials : ['景德镇高白瓷胎', '釉下矿物彩绘'];
    return [
      {
        id: 'bom-1',
        name: `01 器身主体（${task.artifactName.slice(0, 10)}）`,
        material: mats[0] || '高温高白瓷胎体',
        spec: task.constraints?.slice(0, 26) || '器型严格按主方案比例成型，公差 ±1.5mm',
        finish: '1320℃ 高温还原焰烧制 · 釉面莹润',
        colorHex: p1,
      },
      {
        id: 'bom-2',
        name: '02 核心纹样装饰层',
        material: mats[1] || '矿物青花/彩釉手绘与贴花结合',
        spec: '还原核心纹样层次与清晰笔触边界',
        finish: '釉下彩绘封透明亮光保护釉',
        colorHex: p0,
      },
      {
        id: 'bom-3',
        name: '03 口沿/肩部点缀饰带',
        material: mats[2] || '釉上矾红/描金彩绘',
        spec: '纹样环绕对齐误差 ≤0.5mm',
        finish: '二次低温烤花固色',
        colorHex: p2,
      },
      {
        id: 'bom-4',
        name: '04 定制实木底座与防滑垫',
        material: '深色胡桃木/黑檀实木精车',
        spec: '与器足圈严丝合缝承托',
        finish: '哑光木蜡油 + 底部植绒防滑',
        colorHex: '#4A3425',
      },
    ];
  }
  if (/冰箱贴|莲瓣|香插/.test(`${task.category} ${task.title} ${task.artifactName}`)) {
    return [
      {
        id: 'bom-1',
        name: '01 表层半透冷珐琅釉层',
        material: '环保高亮树脂冷珐琅',
        spec: '滴胶厚度 0.9mm · 透底显纹',
        finish: '人工手绘填色 + UV 固化',
        colorHex: task.consistency?.colorPalette?.[0]?.hex || '#8FB8B0',
      },
      {
        id: 'bom-2',
        name: '02 金属浮雕主体',
        material: task.materials?.[0] || '高密度锌合金压铸',
        spec: '外径 68mm · 厚度 3.2mm',
        finish: '精雕模具 + 仿古哑光金电镀',
        colorHex: '#C5A059',
      },
      {
        id: 'bom-3',
        name: '03 背面隐藏强磁吸层',
        material: 'N35 铷铁硼圆形强磁',
        spec: '直径 18mm × 2mm（嵌入式）',
        finish: '环保黑漆防刮缓冲垫',
        colorHex: '#374151',
      },
      {
        id: 'bom-4',
        name: '04 配套桌面磁吸底座',
        material: '仿古铜配重底座',
        spec: '直径 42mm · 配重 35g',
        finish: '底部植绒防滑垫',
        colorHex: '#8B6F47',
      },
    ];
  }
  return [
    {
      id: 'bom-1',
      name: `01 主体结构件（${task.title.slice(0, 12)}）`,
      material: task.materials?.[0] || '主体定制工艺材质',
      spec: task.constraints?.slice(0, 28) || '严格按定稿三视图尺寸比例制作',
      finish: '精细打磨与防氧化表面处理',
      colorHex: task.consistency?.colorPalette?.[0]?.hex || '#135B56',
    },
    {
      id: 'bom-2',
      name: '02 文物核心纹样工艺层',
      material: task.materials?.[1] || '浮雕/蚀刻/彩绘工艺层',
      spec: '保留核心纹样比例与层次细节',
      finish: '高精开模 + 手工精修',
      colorHex: task.consistency?.colorPalette?.[1]?.hex || '#C5A059',
    },
    {
      id: 'bom-3',
      name: '03 配套连接与辅件',
      material: task.materials?.[2] || '金属/实木/丝绸定制辅件',
      spec: '装配公差 ±0.2mm',
      finish: '与主体色卡统一调色',
      colorHex: task.consistency?.colorPalette?.[2]?.hex || '#8B6F47',
    },
  ];
};

export const ExplodedBomPanel: React.FC<ExplodedBomPanelProps> = ({
  task,
  masterImage,
  onNotify,
}) => {
  const [explodePct, setExplodePct] = useState<number>(72);
  const [components, setComponents] = useState<BomComponent[]>(() => getDefaultBom(task));
  const [selectedId, setSelectedId] = useState<string>(() => getDefaultBom(task)[0].id);

  useEffect(() => {
    const next = getDefaultBom(task);
    setComponents(next);
    setSelectedId(next[0]?.id || '');
  }, [task.id]);

  // Add / Edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [addingNew, setAddingNew] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [draftMaterial, setDraftMaterial] = useState('');
  const [draftSpec, setDraftSpec] = useState('');
  const [draftFinish, setDraftFinish] = useState('');
  const [draftColor, setDraftColor] = useState('#0F5F5B');

  const startEdit = (comp: BomComponent) => {
    setAddingNew(false);
    setEditingId(comp.id);
    setDraftName(comp.name);
    setDraftMaterial(comp.material);
    setDraftSpec(comp.spec);
    setDraftFinish(comp.finish);
    setDraftColor(comp.colorHex);
  };

  const startAdd = () => {
    setEditingId(null);
    setAddingNew(true);
    setDraftName(`0${components.length + 1} 新增结构组件`);
    setDraftMaterial('');
    setDraftSpec('');
    setDraftFinish('');
    setDraftColor('#0F5F5B');
  };

  const handleSaveDraft = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftName.trim()) return;
    if (editingId) {
      setComponents((prev) =>
        prev.map((c) =>
          c.id === editingId
            ? {
                ...c,
                name: draftName.trim(),
                material: draftMaterial.trim() || c.material,
                spec: draftSpec.trim() || c.spec,
                finish: draftFinish.trim() || c.finish,
                colorHex: draftColor,
              }
            : c
        )
      );
      setEditingId(null);
      onNotify('已更新组件材质与工艺规格');
    } else {
      const created: BomComponent = {
        id: `bom-${Date.now()}`,
        name: draftName.trim(),
        material: draftMaterial.trim() || '锌合金 / 环保树脂',
        spec: draftSpec.trim() || '按主尺寸比例适配',
        finish: draftFinish.trim() || '哑光精修工艺',
        colorHex: draftColor,
      };
      setComponents((prev) => [...prev, created]);
      setSelectedId(created.id);
      setAddingNew(false);
      onNotify(`已添加结构组件：${created.name}`);
    }
  };

  const handleDelete = (id: string) => {
    if (components.length <= 1) return;
    setComponents((prev) => {
      const next = prev.filter((c) => c.id !== id);
      if (selectedId === id && next[0]) setSelectedId(next[0].id);
      return next;
    });
    onNotify('已删除该组件层级');
  };

  const handleExportBomSheet = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 2400;
    canvas.height = 1600;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, 2400, 1600);

    // Header
    ctx.fillStyle = '#0F5F5B';
    ctx.fillRect(0, 0, 2400, 120);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 40px "Microsoft YaHei", sans-serif';
    ctx.fillText(`博韵云创 · 材质组件与拆分组合工艺单 | ${task.title}`, 70, 74);

    // Draw exploded stack on left
    const cx = 620;
    const baseY = 460;
    const gap = 165;
    components.forEach((comp, idx) => {
      const y = baseY + idx * gap;
      ctx.save();
      ctx.fillStyle = comp.colorHex;
      ctx.globalAlpha = 0.22;
      ctx.beginPath();
      ctx.ellipse(cx, y, 260, 82, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = comp.colorHex;
      ctx.lineWidth = 5;
      ctx.stroke();

      // Callout line
      ctx.beginPath();
      ctx.moveTo(cx + 265, y);
      ctx.lineTo(1080, y);
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#111318';
      ctx.font = '700 30px "Microsoft YaHei", sans-serif';
      ctx.fillText(comp.name, 1110, y - 16);
      ctx.fillStyle = '#475569';
      ctx.font = '400 24px "Microsoft YaHei", sans-serif';
      ctx.fillText(`材质：${comp.material}  |  尺寸：${comp.spec}`, 1110, y + 22);
      ctx.fillText(`表面工艺：${comp.finish}`, 1110, y + 58);
      ctx.restore();
    });

    ctx.fillStyle = '#94A3B8';
    ctx.font = '400 22px monospace';
    ctx.fillText(`项目编号：${task.code} · 馆藏原型：${task.museum} ${task.artifactName}`, 70, 1540);

    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `${task.code}_材质组件拆分工艺单_2.4K.png`;
    a.click();
    onNotify('已导出 2400×1600 材质与组件拆分组合工艺单 PNG');
  };

  return (
    <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left: Interactive Exploded Isometric Diagram */}
      <div className="lg:col-span-7 studio-card rounded-[22px] p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[#111318] flex items-center gap-1.5">
              <Layers className="w-4 h-4 text-[#0F5F5B]" />
              组件拆分组合视图（爆炸图）
            </h3>
            <p className="text-[11px] text-[#868C98] mt-0.5">
              拖动滑块查看组装态与分层拆解结构，点击任意层查看工艺
            </p>
          </div>
          <span className="text-[11px] font-mono text-[#0F5F5B] bg-[#EBF5F4] px-2 py-0.5 rounded-md shrink-0">
            {explodePct === 0 ? '组装态' : `拆分 ${explodePct}%`}
          </span>
        </div>

        {/* Exploded Interactive Stage */}
        <div className="relative h-[calc(100vh-320px)] min-h-[440px] rounded-xl bg-studio-grid border border-[#1C1917]/[0.06] overflow-hidden flex items-center justify-center">
          {/* Reference thumbnail badge */}
          <div className="absolute top-3 left-3 flex items-center gap-2 bg-white/90 backdrop-blur-xs border border-black/[0.07] rounded-lg p-1.5 shadow-2xs z-20">
            <img src={masterImage} alt="成品参考" className="w-8 h-8 rounded object-cover" />
            <div className="text-[10px] leading-tight pr-1">
              <div className="font-semibold text-[#111318]">成品总装对照</div>
              <div className="text-[#868C98]">{components.length} 个独立组件</div>
            </div>
          </div>

          {/* Isometric Stacked Layers */}
          <div className="relative w-full h-full flex items-center justify-center">
            {components.map((comp, idx) => {
              const centerOffset = idx - (components.length - 1) / 2;
              const yOffset = centerOffset * (16 + (explodePct / 100) * 58);
              const isSel = selectedId === comp.id;
              return (
                <button
                  key={comp.id}
                  type="button"
                  onClick={() => setSelectedId(comp.id)}
                  style={{
                    transform: `translateY(${yOffset}px)`,
                    zIndex: components.length - idx,
                  }}
                  className="absolute flex items-center gap-3 cursor-pointer group transition-transform duration-200"
                >
                  {/* Isometric 3D Disk Layer */}
                  <div
                    className={`w-48 h-16 rounded-[999px] border-2 flex items-center justify-center transition-all ${
                      isSel
                        ? 'scale-105 shadow-lg ring-4 ring-[#0F5F5B]/15'
                        : 'opacity-88 group-hover:scale-103'
                    }`}
                    style={{
                      background: `linear-gradient(135deg, ${comp.colorHex}55, ${comp.colorHex}25)`,
                      borderColor: isSel ? '#0F5F5B' : comp.colorHex,
                    }}
                  >
                    <span className="text-[11px] font-semibold text-[#111318] bg-white/85 px-2.5 py-0.5 rounded-full shadow-2xs truncate max-w-[165px]">
                      {comp.name}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Explode Spacing Slider */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-[#525866]">
            <span>组装态（0%）</span>
            <span className="font-medium text-[#111318]">拖拽调节爆炸拆分间距</span>
            <span>全拆解（100%）</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={explodePct}
            onChange={(e) => setExplodePct(Number(e.target.value))}
            className="w-full accent-[#0F5F5B]"
          />
        </div>

        <button
          type="button"
          onClick={handleExportBomSheet}
          className="studio-btn-primary w-full py-2.5 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          导出 2.4K 组件拆分与材质工艺单 (PNG)
        </button>
      </div>

      {/* Right: Editable Material & Component BOM List */}
      <div className="lg:col-span-5 studio-card rounded-[22px] p-5 space-y-3.5">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-[#111318]">材质与组件明细（BOM）</h3>
            <p className="text-[11px] text-[#868C98] mt-0.5">支持增删改每个结构件的材质、公差与工艺</p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setComponents(getDefaultBom(task));
                setEditingId(null);
                setExplodePct(55);
                onNotify('已恢复默认组件结构清单');
              }}
              className="px-2.5 py-1.5 rounded-lg border border-[#1C1917]/[0.1] bg-white hover:bg-[#FAF8F4] text-[#5C5954] text-xs font-medium cursor-pointer"
            >
              恢复默认
            </button>
            <button
              type="button"
              onClick={startAdd}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#E9F3F1] hover:bg-[#DDEFEB] text-[#135B56] text-xs font-medium cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> 新增组件
            </button>
          </div>
        </div>

        <div className="space-y-2.5 max-h-[calc(100vh-280px)] min-h-[420px] overflow-y-auto pr-0.5">
          {components.map((comp) => {
            const isSel = selectedId === comp.id;
            const isEditing = editingId === comp.id;

            if (isEditing) {
              return (
                <form
                  key={comp.id}
                  onSubmit={handleSaveDraft}
                  className="p-3.5 rounded-xl border border-[#0F5F5B] bg-[#EBF5F4]/30 space-y-2 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={draftColor}
                      onChange={(e) => setDraftColor(e.target.value)}
                      className="w-7 h-7 rounded cursor-pointer border-0"
                    />
                    <input
                      type="text"
                      required
                      value={draftName}
                      onChange={(e) => setDraftName(e.target.value)}
                      placeholder="组件名称"
                      className="flex-1 px-2.5 py-1.5 rounded-lg border border-black/[0.12] bg-white text-xs"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={draftMaterial}
                      onChange={(e) => setDraftMaterial(e.target.value)}
                      placeholder="材质（如 925纯银）"
                      className="px-2.5 py-1.5 rounded-lg border border-black/[0.12] bg-white text-xs"
                    />
                    <input
                      type="text"
                      value={draftSpec}
                      onChange={(e) => setDraftSpec(e.target.value)}
                      placeholder="尺寸与公差"
                      className="px-2.5 py-1.5 rounded-lg border border-black/[0.12] bg-white text-xs"
                    />
                  </div>
                  <input
                    type="text"
                    value={draftFinish}
                    onChange={(e) => setDraftFinish(e.target.value)}
                    placeholder="表面工艺说明"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-black/[0.12] bg-white text-xs"
                  />
                  <div className="flex justify-end gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="px-2.5 py-1 rounded-lg border border-black/[0.1] bg-white text-[11px] text-[#525866] cursor-pointer"
                    >
                      <X className="w-3 h-3 inline mr-0.5" /> 取消
                    </button>
                    <button
                      type="submit"
                      className="px-2.5 py-1 rounded-lg bg-[#0F5F5B] text-white text-[11px] font-medium cursor-pointer"
                    >
                      <Check className="w-3 h-3 inline mr-0.5" /> 保存
                    </button>
                  </div>
                </form>
              );
            }

            return (
              <div
                key={comp.id}
                onClick={() => setSelectedId(comp.id)}
                className={`p-3.5 rounded-xl border transition-all cursor-pointer ${
                  isSel
                    ? 'border-[#0F5F5B] bg-[#EBF5F4]/40'
                    : 'border-black/[0.07] bg-[#FAFBFD] hover:border-black/15'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-3 h-3 rounded-full shrink-0 border border-black/15"
                      style={{ backgroundColor: comp.colorHex }}
                    />
                    <span className="text-xs font-semibold text-[#111318] truncate">
                      {comp.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      title="编辑组件"
                      onClick={(e) => {
                        e.stopPropagation();
                        startEdit(comp);
                      }}
                      className="p-1 rounded text-[#868C98] hover:text-[#111318] hover:bg-white cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    {components.length > 1 && (
                      <button
                        type="button"
                        title="删除组件"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDelete(comp.id);
                        }}
                        className="p-1 rounded text-[#868C98] hover:text-[#B91C1C] hover:bg-white cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-[#525866]">
                  <div>
                    <span className="text-[#868C98]">材质：</span>
                    {comp.material}
                  </div>
                  <div>
                    <span className="text-[#868C98]">规格：</span>
                    {comp.spec}
                  </div>
                  <div className="col-span-2">
                    <span className="text-[#868C98]">表面工艺：</span>
                    {comp.finish}
                  </div>
                </div>
              </div>
            );
          })}

          {addingNew && (
            <form
              onSubmit={handleSaveDraft}
              className="p-3.5 rounded-xl border border-[#0F5F5B] bg-[#EBF5F4]/30 space-y-2 text-xs"
            >
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={draftColor}
                  onChange={(e) => setDraftColor(e.target.value)}
                  className="w-7 h-7 rounded cursor-pointer border-0"
                />
                <input
                  type="text"
                  required
                  autoFocus
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  placeholder="组件名称"
                  className="flex-1 px-2.5 py-1.5 rounded-lg border border-black/[0.12] bg-white text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={draftMaterial}
                  onChange={(e) => setDraftMaterial(e.target.value)}
                  placeholder="材质（如 仿古黄铜）"
                  className="px-2.5 py-1.5 rounded-lg border border-black/[0.12] bg-white text-xs"
                />
                <input
                  type="text"
                  value={draftSpec}
                  onChange={(e) => setDraftSpec(e.target.value)}
                  placeholder="尺寸公差（如 厚1.5mm）"
                  className="px-2.5 py-1.5 rounded-lg border border-black/[0.12] bg-white text-xs"
                />
              </div>
              <input
                type="text"
                value={draftFinish}
                onChange={(e) => setDraftFinish(e.target.value)}
                placeholder="表面工艺（如 哑光电镀+滴胶）"
                className="w-full px-2.5 py-1.5 rounded-lg border border-black/[0.12] bg-white text-xs"
              />
              <div className="flex justify-end gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => setAddingNew(false)}
                  className="px-2.5 py-1 rounded-lg border border-black/[0.1] bg-white text-[11px] text-[#525866] cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="px-2.5 py-1 rounded-lg bg-[#0F5F5B] text-white text-[11px] font-medium cursor-pointer"
                >
                  添加组件
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
