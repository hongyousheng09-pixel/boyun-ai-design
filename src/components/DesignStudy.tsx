import { useRef, useState, type ReactNode } from 'react';
import {
  ArrowLeft, ArrowRight, BookOpen, Check, ChevronDown, Download, Eye, EyeOff, FastForward, FileCheck2,
  LoaderCircle, Maximize2, Pause, PencilRuler, Play, RotateCcw, ScanLine, Sparkles, X,
} from 'lucide-react';
import { exportStudy, studies, studyImages, studyUrl, type Finish, type Study } from '../utils/designStudies';
import { usePlayback } from '../utils/usePlayback';
import './DesignStudy.css';

const stages = ['取样', '重绘', '构图', '生图', '调色', '交付'];
const shortcuts = new Map([['lineart', 1], ['concept', 3], ['deepen', 5], ['archive', 6]]);
const finishes: Finish[] = ['main', 'accent'];
const callTime = 2500;

function instructions(s: Study, color: string) {
  const scan = <ScanLine size={16} />;
  const drawing = <PencilRuler size={16} />;
  const proof = <FileCheck2 size={16} />;
  const jimeng = <img src="/assets/brands/jimeng.png" alt="" />;
  const writer = <img src="/assets/brands/deepseek.png" alt="" />;
  const vision = <img src="/assets/brands/doubao.png" alt="" />;
  const library = <BookOpen size={16} />;
  const ps = <b className="study-ps">Ps</b>;
  return [
    {
      title: '这次要设计什么？', brief: s.brief, action: '定位' + s.focus,
      calls: [
        [scan, '从参考图里取什么', s.issue],
        [drawing, '准备怎么用', s.layout],
      ],
    },
    {
      title: '找到' + s.focus, brief: s.issue, action: '用这处细节重绘',
      calls: [
        [vision, '豆包视觉 · 定位选区', s.locate],
        [ps, 'Photoshop · 裁出参考', '从「' + s.source + '」裁出' + s.focus + '。保留原图明暗，用来辨认轮廓和前后关系。'],
      ],
    },
    {
      title: '提炼' + s.motif, brief: '保留' + s.focus + '最容易辨认的形状，重新安排线条的疏密。',
      action: '用这组线条排构图',
      calls: [
        [library, '知识库 · 查找工艺参考', s.issue],
        [drawing, 'Illustrator · 重绘纹样', s.redraw],
      ],
    },
    {
      title: '把纹样放到产品上', brief: '先看比例、朝向和留白。确认这张构图后，再让即梦补上颜色和材质。',
      action: '确认构图，生成效果图',
      calls: [
        [library, '知识库 · 匹配产品结构', s.layout],
        [jimeng, '即梦 · 构图草图', '用「' + s.motif + '」作形状参考，输出' + s.name + '的线描草图。记录轮廓与相对位置，作为下一步的构图约束。'],
      ],
    },
    {
      title: '生成' + s.name, brief: '用刚才的草图控制形状，用提示词确定材质、光线和环境。',
      action: '试调' + s.target,
      calls: [
        [writer, 'DeepSeek · 编写提示词', s.prompt + '。'],
        [jimeng, '即梦 · 图生图', '提交构图草图、' + s.motif + '和提示词。按任务编号查询进度，取回效果图，核对' + s.protect + '。'],
      ],
    },
    {
      title: '只调整' + s.target, brief: s.adjust, action: '确认' + color + '，整理交付稿',
      calls: [
        [vision, '豆包视觉 · 识别部件', '沿' + s.target + '边缘生成选区，锁定' + s.protect + '。'],
        [ps, 'Photoshop · 蒙版调色', '在选区内从' + s.colors[0] + '调到' + s.colors[1] + '，沿用原图的明暗和高光。截取相同位置做对照。'],
      ],
    },
    {
      title: color + ' · 定稿', brief: '点画布上的眼睛切换' + s.target + '的颜色。设计包会采用当前配色，包含过程图、定稿、局部放大图、设计说明和分层 PSD。',
      action: '下载设计包',
      calls: [
        [ps, 'Photoshop · 检查细节', '从选定的' + color + '版本裁出' + s.target + '，核对边缘和明暗衔接。'],
        [proof, '博韵 · 整理设计包', '将「' + s.source + '」的取样、重绘方法和初稿提示词写入说明，附上定稿配色与对应的局部图。'],
      ],
    },
  ] as const;
}

function StudyImage({ src, label, area }: { src: string; label: string; area?: Study['area'] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [failed, setFailed] = useState(false);
  const [left, top, right, bottom] = area ?? [0, 0, 0, 0];
  const picture = <>
    <img src={src} alt={label} onLoad={() => setFailed(false)} onError={() => setFailed(true)} />
    {area && <i className="study-region" style={{
      left: left / 4.95 + '%', top: top / 4.95 + '%',
      width: (right - left) / 4.95 + '%', height: (bottom - top) / 4.95 + '%',
    }} />}
  </>;
  return <figure>
    <button className="study-image" onClick={() => dialog.current?.showModal()} aria-label={'放大' + label}>
      <span className="study-photo">{picture}</span>
      <Maximize2 size={16} />
    </button>
    <figcaption>{failed ? '素材加载失败，请刷新重试' : label}</figcaption>
    <dialog ref={dialog} aria-label={label} onClick={() => dialog.current?.close()}>
      <button aria-label="关闭大图"><X size={22} /></button>
      <span className="study-photo">{picture}</span>
    </dialog>
  </figure>;
}

interface CanvasProps {
  study: Study;
  step: number;
  finish: Finish;
  progress: number;
  onSelect: (next: Finish) => void;
}

function Canvas({ study, step, finish, progress, onSelect }: CanvasProps) {
  const [detail, setDetail] = useState(true);
  const images = studyImages(study, finish);
  const color = study.colors[finishes.indexOf(finish)];
  const sources = [images.source, images.focus, images.motif, images.sketch, images.main, images.final];
  const labels = [study.source, study.focus, study.motif, '构图草图', '效果初稿 · ' + study.colors[0], color + ' · 选定稿'];
  const frame = (index: number, mark = false) => <StudyImage src={sources[index]} label={labels[index]} area={mark ? study.area : undefined} />;
  const reveal = progress >= .58;
  if (step === 0) return frame(0);
  if (step === 1 && !reveal) return frame(0, true);
  if (!reveal) return frame(step - 1);
  if (step === 5) return <>
    <div className="study-toggle">
      <button aria-pressed={detail} onClick={() => setDetail(true)}>局部对照</button>
      <button aria-pressed={!detail} onClick={() => setDetail(false)}>完整效果</button>
    </div>
    <div className="study-pair study-colors">
      {finishes.map((variant, i) => <div key={variant} data-chosen={finish === variant}>
        <StudyImage src={detail ? studyImages(study, variant).detail : images[variant]} label={study.colors[i]} />
        <button disabled={progress < 1} aria-pressed={variant === finish} onClick={() => onSelect(variant)}>
          {finish === variant && <Check size={15} />}{variant === finish ? '已选' : '选用'}{study.colors[i]}
        </button>
      </div>)}
    </div>
  </>;
  if (step === 6) return <div className="study-pair study-proof">
    {frame(5)}<StudyImage src={images.detail} label={study.target + ' · 局部放大'} />
  </div>;
  return <div className={'study-pair study-step-' + step}>
    {frame(step - 1, step === 1)}
    <ArrowRight size={19} />
    <div className="study-emerging" style={{ filter: 'blur(' + (1 - progress) ** 2 * 45 + 'px)' }}>
      {frame(step)}
    </div>
  </div>;
}

function Call({ icon, title, detail, progress, paused }: {
  icon: ReactNode; title: string; detail: string; progress: number; paused: boolean;
}) {
  const running = progress > 0 && progress < 1;
  return <li data-status={progress === 1 ? 'done' : running ? 'active' : 'pending'}>
    <div><span>{icon}</span><strong>{title}</strong>
      {progress === 1 && <Check size={15} />}
      {running && (paused ? <Pause size={14} /> : <LoaderCircle className="animate-spin" size={15} />)}
    </div>
    {progress > 0 && <p className={running && !paused ? 'is-streaming' : ''}>
      {detail.slice(0, Math.ceil(detail.length * progress * 1.1))}
    </p>}
  </li>;
}

export interface DesignStudyProps {
  initialSlug?: string;
  initialStep?: number;
  onExit?: () => void;
}

export function DesignStudy(props?: DesignStudyProps) {
  const params = new URLSearchParams(window.location.search);
  const [activeSlug, setActiveSlug] = useState<string>(
    props?.initialSlug || params.get('project') || studies[0].slug
  );
  const study = studies.find(item => item.slug === activeSlug) ?? studies[0];
  const initial = props?.initialStep ?? shortcuts.get(params.get('stage') ?? '') ?? 0;
  const [step, setStep] = useState(initial);
  const [reached, setReached] = useState(initial);
  const [finish, setFinish] = useState<Finish>('main');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const color = study.colors[finishes.indexOf(finish)];
  const guide = instructions(study, color)[step];
  const total = callTime * guide.calls.length;
  const { time, paused, playing, done, setPaused, restart, skip } = usePlayback(total, !initial);
  const delivery = step === stages.length;
  const images = studyImages(study, finish);

  function showStep(index: number) {
    setError('');
    setStep(index);
    setReached(previous => Math.max(index, previous));
    restart();
    window.scrollTo(0, 0);
  }

  async function proceed() {
    if (!delivery) {
      showStep(step + 1);
      return;
    }
    setBusy(true);
    setError('');
    try {
      await exportStudy(study, finish);
    } catch {
      setError('有素材未能加载，请重新下载设计包。');
    } finally {
      setBusy(false);
    }
  }

  return <main className="study">
    <header className="study-bar">
      {props?.onExit ? (
        <button type="button" onClick={props.onExit}><ArrowLeft size={16} />返回工作台</button>
      ) : (
        <a href="/"><ArrowLeft size={16} />返回平台</a>
      )}
      <label>
        <select aria-label="切换设计项目" value={study.slug} onChange={event => {
          const next = studies.find(item => item.slug === event.target.value);
          if (!next) return;
          if (props?.onExit) {
            setActiveSlug(next.slug);
            setStep(0);
            setReached(0);
            setFinish('main');
            restart();
          } else {
            window.location.assign(studyUrl(next));
          }
        }}>
          {studies.map(item => <option key={item.slug} value={item.slug}>{item.name}</option>)}
        </select>
        <ChevronDown size={15} />
      </label>
      <nav aria-label="设计步骤">
        {stages.map((label, i) => <button key={label} disabled={i >= reached || busy}
          aria-current={i + 1 === step ? 'step' : undefined} onClick={() => showStep(i + 1)}>
          {i + 1 < step ? <Check size={13} /> : <span>{i + 1}</span>}{label}
        </button>)}
      </nav>
      {props?.onExit ? (
        <button type="button" onClick={() => showStep(0)}><RotateCcw size={15} />从头开始</button>
      ) : (
        <a href={studyUrl(study)}><RotateCcw size={15} />从头开始</a>
      )}
    </header>
    <section className="study-board">
      <div className="study-label">
        <span>{step ? stages[step - 1] : '原型参考'}</span>
        {study.source}
        {delivery && done && <button className="study-layer" aria-pressed={finish === 'accent'}
          disabled={busy} onClick={() => setFinish(finish === 'accent' ? 'main' : 'accent')}>
          {finish === 'accent' ? <Eye size={16} /> : <EyeOff size={16} />}
          {study.target} · {study.colors[1]}调色层
        </button>}
      </div>
      <div className="study-art">
        <Canvas key={step} study={study} step={step} finish={finish} progress={time / total} onSelect={value => {
          setFinish(value);
          setReached(5);
        }} />
      </div>
    </section>
    <aside className="study-panel">
      <div className="study-body">
        <div className="study-agent"><Sparkles size={18} />博韵设计助手<span>工艺推演</span></div>
        <h1 className="font-serif-cn">{guide.title}</h1>
        <p>{guide.brief}</p>
        <div className="study-divider">
          {step ? 'AI 调用过程' : '设计建议'}
          {step > 0 && <span role="status">{done ? '本步完成' : (paused ? '已暂停' : '执行中') + ' · ' + Math.floor(time / total * 100) + '%'}</span>}
        </div>
        <ol>{guide.calls.map(([icon, title, detail], index) =>
          <Call key={title} icon={icon} title={title} detail={detail} paused={paused}
            progress={Math.min(1, Math.max(0, time / callTime - index))} />)}
        </ol>
      </div>
      <footer>
        {error && <p role="alert">{error}</p>}
        {done && step > 0 && <div className="study-actions">
          <button disabled={busy} onClick={() => showStep(step)}><RotateCcw size={14} />重播过程</button>
          {delivery && <a href={images.final} download={study.name + '-' + color + '.webp'}>
            <Download size={14} />单独下载定稿
          </a>}
        </div>}
        {done ? <button className="study-primary" disabled={busy} onClick={proceed}>
          {busy ? '正在打包…' : guide.action}{delivery ? <Download size={17} /> : <ArrowRight size={17} />}
        </button> : <>
          <progress aria-label="当前步骤进度" max={total} value={time} />
          <div className="study-actions">
            <button onClick={() => setPaused(!paused)}>{playing ? <Pause size={15} /> : <Play size={15} />}{paused ? '继续' : '暂停'}</button>
            <button onClick={skip}><FastForward size={15} />跳至结果</button>
          </div>
        </>}
      </footer>
    </aside>
  </main>;
}
