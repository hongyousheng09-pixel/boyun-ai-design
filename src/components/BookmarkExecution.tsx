import { useMemo, type ReactNode } from 'react';
import { ArrowRight, BookOpen, Download, Layers } from 'lucide-react';
import { enamelImage, motifPosition, painting, type Enamel, type Motif, type Treatment } from '../utils/bookmarkStudio';
import { DesignExecution } from './DesignExecution';

interface ExecutionProps {
  motif: Motif;
  enamel: Enamel;
  treatment: Treatment | null;
  cutout: ReactNode;
  preview: ReactNode;
  editedPreview: ReactNode;
  reviewed: boolean;
  error: string;
  onBack: () => void;
  onEdit: () => void;
  onDownload: () => void;
}

function designScript(motif: Motif, treatment: Treatment | null, enamel: Enamel) {
  const name = treatment ? '自选纹样' : motif.name;
  const reference = treatment ? '上传图的' + treatment : '《莲花和鸟》中的' + name;
  const details = treatment ? '选区的轮廓和比例' : motif.detail;
  const design = treatment ? name : motif.enamels[enamel] + name + '金线珐琅';
  const prompt = '将' + design + '嵌入圆形黄铜书签，保留' + details +
    '。' + motif.palette + '。书签平放在书页上，柔和侧光，完整展示签身。';
  const steps = [
    {
      tool: '豆包视觉', title: '读取选区', icon: <img src="/assets/brands/doubao.png" alt="" />,
      active: '豆包视觉正在读取选区边界和形态',
      summary: reference + ' → 透明纹样',
      detail: '沿选区边缘提取' + name + '，保留' + details + '。' +
        (treatment ? '使用上传图的' + treatment + '作为纹样。' : '记录形状，按已选方案重绘。'),
      duration: 2100,
    },
    {
      tool: '设计知识库', title: treatment ? '查找可复用的方案' : '匹配珐琅工艺与配色', icon: <BookOpen size={16} />,
      active: '正在按纹样、品类和材质查找参考',
      summary: design + ' → 圆形嵌饰与流苏配色',
      detail: (treatment ? '找到「圆形黄铜书签」和「釉色与丝线搭配」两条参考。' : motif.redraw) +
        '将' + design + '置于签头中心，选用' + motif.palette + '。',
      duration: 2400,
    },
    {
      tool: 'DeepSeek', title: '编写生图提示词', icon: <img src="/assets/brands/deepseek.png" alt="" />,
      active: '正在合并纹样特征、参考配色和构图要求',
      summary: '选区特征与设计要求 → 即梦提示词',
      detail: prompt,
      duration: 3500,
    },
    {
      tool: '即梦', title: '生成书签效果图', icon: <img src="/assets/brands/jimeng.png" alt="" />,
      active: (progress: number) => {
        if (progress < .25) return '正在提交参考图和提示词';
        return progress < .75 ? '即梦正在生成书签产品图' : '正在取回即梦效果图';
      },
      summary: '透明纹样与提示词 → 书签效果图',
      detail: '提交' + design + '透明图和上一步的提示词。收到任务编号，按编号查询生成进度。取回一张竖版效果图，交给 Photoshop 分层。',
      duration: 4900,
    },
    {
      tool: 'Photoshop', title: '整理可编辑图层', icon: <span className="execution-ps">Ps</span>,
      active: '正在对齐原始纹样和签头，整理独立图层',
      summary: '书签效果与透明纹样 → 九层精修稿',
      detail: '将' + name + '、釉面、金属边框、签柄、挂绳、装饰珠、流苏、投影和背景分别整理为独立图层。',
      duration: 2600,
    },
  ];
  return {
    name,
    design,
    request: '用' + reference + '设计一枚黄铜书签，' + (treatment ? '保留' + details : '采用' + design) +
      '。请给我看效果图，再留一份能单独改纹样的分层稿。',
    plan: '先提取' + name + '，再检索设计知识库，按选定的结构和配色编写提示词。即梦生成效果图后，将纹样单独分层。',
    result: '已备好' + name + '书签效果图和九层精修稿。确认构图后，可以单独给挂坠珠子换色。',
    steps,
  };
}

export function BookmarkExecution({
  motif, enamel, treatment, cutout, preview, editedPreview, reviewed, error, onBack, onEdit, onDownload,
}: ExecutionProps) {
  const script = useMemo(() => designScript(motif, treatment, enamel), [motif, treatment, enamel]);
  return <DesignExecution
    title={(treatment ? '自选纹样' : motif.enamels[enamel] + motif.name) + '书签'}
    script={script}
    reviewed={reviewed}
    onBack={onBack}
    backLabel={treatment ? '重选元素' : '重选配色'}
    attachments={<>
      {!treatment && <span><img src={painting} alt="" />《莲花和鸟》</span>}
      <span>{cutout} {script.name}选区</span>
      {!treatment && <span><img src={enamelImage(motif, enamel)} alt="" />{motif.enamels[enamel]}</span>}
    </>}
  >
    {({ finished, progress, done }) => {
      const generating = finished === 3;
      const drawing = generating && progress >= .25;
      const artworkReady = finished >= 4;
      const showSource = finished === 0 && !treatment;
      const showEdits = done && !!editedPreview;
      const redrawn = !treatment && (finished >= 2 || (finished === 1 && progress > .4));
      const blur = drawing ? 24 * (1 - progress) ** 2 : 0;

      function previewTitle() {
        if (showEdits) return '精修后的书签';
        if (artworkReady) return '书签效果图';
        if (generating) return '即梦 · 图生图预演';
        if (redrawn) return '重绘纹样 · ' + motif.enamels[enamel];
        if (finished >= 2) return '纹样与参考配色';
        return showSource ? '原画选区' : '透明纹样';
      }
      return <>
        <h2>{previewTitle()}</h2>
        <div className={'execution-art' + (artworkReady || drawing || showSource ? ' is-ready' : ' bg-checkerboard')}>
          {showSource ? <div className="bookmark-painting">
            <img src={painting} alt="《莲花和鸟》" />
            <div style={motifPosition(motif)}>{cutout}</div>
          </div> : drawing || artworkReady ?
            <div className="execution-render" style={{ filter: drawing ? 'blur(' + blur + 'px)' : 'none' }}>
              {showEdits ? editedPreview : preview}
            </div> : redrawn ? <img src={enamelImage(motif, enamel)} alt={script.design} /> : cutout}
        </div>
        {artworkReady ? <div className="execution-delivery">
          <div><Layers size={16} />{finished === 5 ? '九层精修稿' : '正在整理图层'}<span>1200 × 1360 px</span></div>
          {finished === 5 && <p>{script.name}、装饰珠、流苏等均可单独调整。</p>}
          {done && <>
            <button className="bookmark-next" onClick={onEdit}>{showEdits ? '继续局部精修' : '选用此方案，局部精修'} <ArrowRight size={15} /></button>
            <button className="bookmark-text" onClick={onDownload}><Download size={15} /> 下载 PNG</button>
          </>}
        </div> : <div className="execution-delivery">
          <b>{redrawn ? script.design : script.name + ' · ' + (treatment || motif.detail)}</b>
          {finished >= 2 ? <p className="execution-palette">
            {motif.swatches.map(color => <i key={color} style={{backgroundColor: color}} />)}
            {motif.palette}
          </p> : <p>{treatment ? '选区将作为即梦的图像参考。' : '使用重绘的珐琅纹样作为即梦的图像参考。'}</p>}
          {generating && <>
            <div>参考图 1 张 · 提示词 1 条<span>{Math.floor(progress * 100)}%</span></div>
            <progress aria-label="即梦预演进度" max={100} value={progress * 100} />
          </>}
        </div>}
        {error && <p role="alert">{error}</p>}
      </>;
    }}
  </DesignExecution>;
}
