import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Brush, Check, RotateCcw, Upload } from 'lucide-react';
import { writePsd } from 'ag-psd';
import { ManualSelection, PaintingSelection } from './BookmarkSelection';
import { BookmarkEditor, Pixels } from './BookmarkEditor';
import { BookmarkExecution } from './BookmarkExecution';
import {
  assetRoot, collection, composeProduct, enamelImage, loadImage, loadProduct, selectPixels, treatElement,
  type Edits, type Enamel, type Motif, type Product, type Region, type Treatment,
} from '../utils/bookmarkStudio';
import { usePlayback } from '../utils/usePlayback';
import './BookmarkWalkthrough.css';

const stages = ['选取元素', '重绘纹样', '书签效果', '局部精修'] as const;
type Stage = typeof stages[number];

function EnamelChoices({ motif, value, select, onBack, onGenerate, onExit }: {
  motif: Motif;
  value: Enamel;
  select: (value: Enamel) => void;
  onBack: () => void;
  onGenerate: () => void;
  onExit?: () => void;
}) {
  const duration = 3100;
  const { time, done, restart, skip } = usePlayback(duration);
  const progress = time / duration;
  return <main className="bookmark-studio">
    <header className="bookmark-nav">
      <button className="bookmark-text" onClick={onBack}><ArrowLeft size={16} />重选元素</button>
      <ol>{stages.map(item => <li key={item} aria-current={item === '重绘纹样' ? 'step' : undefined}>{item}</li>)}</ol>
      {onExit ? (
        <button type="button" className="bookmark-text" onClick={onExit}>返回工作台</button>
      ) : (
        <a href="/">返回平台</a>
      )}
    </header>
    <div className="bookmark-content">
      <h1 className="font-serif-cn">把{motif.name}重绘成珐琅纹样</h1>
      <div className="bookmark-layout">
        <section className="enamel-board">
          <figure>
            <img src={assetRoot + motif.id + '.webp'} alt={motif.name + '原图选区'} />
            <figcaption>原画局部</figcaption>
          </figure>
          <ArrowRight size={20} />
          <figure>
            <img src={enamelImage(motif, value)} alt={motif.enamels[value] + motif.name}
              style={{ clipPath: 'inset(0 ' + (100 * (1 - progress)) + '% 0 0)' }} />
            <figcaption>{done ? motif.enamels[value] + ' · 金线珐琅' : '正在重绘…'}</figcaption>
          </figure>
        </section>
        <aside className="bookmark-panel">
          <h2>选一版放上书签</h2>
          <p>设计助手 · 工艺纹样重绘</p>
          <p className="enamel-tip">{motif.redraw.slice(0, Math.ceil(progress * motif.redraw.length))}</p>
          <div className="bookmark-options">{([0, 1] as const).map(index =>
            <button key={index} aria-pressed={index === value} onClick={() => select(index)}>
              <img src={enamelImage(motif, index)} alt="" />
              {motif.enamels[index]}{index === value && <Check size={18} />}
            </button>)}</div>
          {done ? <>
            <button className="bookmark-next" onClick={onGenerate}>生成{motif.enamels[value]}{motif.name}书签 <ArrowRight size={16} /></button>
            <button className="bookmark-text" onClick={restart}><RotateCcw size={14} />重播重绘</button>
          </> : <button className="bookmark-next" onClick={skip}>跳至结果</button>}
        </aside>
      </div>
    </div>
  </main>;
}

export interface BookmarkWalkthroughProps {
  initialMotifId?: 'lotus' | 'bird' | 'leaf';
  startInEditor?: boolean;
  onExit?: () => void;
}

export function BookmarkWalkthrough(props?: BookmarkWalkthroughProps) {
  const initialMotifId = props?.initialMotifId;
  const startInEditor = props?.startInEditor;
  const onExit = props?.onExit;

  const [entry] = useState(() => {
    if (initialMotifId) {
      const m = collection.find(item => item.id === initialMotifId) ?? collection[0];
      return { motif: m, edit: Boolean(startInEditor) };
    }
    const params = new URLSearchParams(window.location.search);
    const edit = params.get('edit');
    const motif = collection.find(item => item.id === (edit || params.get('play'))) ?? null;
    return { motif, edit: Boolean(edit && motif) };
  });
  const [choice, setChoice] = useState<Motif | null>(entry.motif);
  const [stage, setStage] = useState<Stage>(entry.edit ? '局部精修' : choice ? '书签效果' : '选取元素');
  const [enamel, setEnamel] = useState<Enamel>(0);
  const [reviewed, setReviewed] = useState(false);
  const [replay, setReplay] = useState(0);
  const [painting, setPainting] = useState(false);
  const [custom, setCustom] = useState<HTMLImageElement | null>(null);
  const [regions, setRegions] = useState<Region[]>([]);
  const [erase, setErase] = useState(false);
  const [method, setMethod] = useState<Treatment>('原色元素');
  const [product, setProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [edits, setEdits] = useState<Edits>({});
  const [exported, setExported] = useState(false);
  const request = useRef(0);
  const picking = stage === '选取元素' || stage === '重绘纹样';
  const motif = choice ?? collection[0];
  const crop = useMemo(() => custom && regions.length ? selectPixels(custom, regions) : null, [custom, regions]);
  const element = useMemo(() => crop && treatElement(crop, method), [crop, method]);
  const original = useMemo(() => product && composeProduct(product, {}), [product]);
  const rendered = useMemo(() => {
    if (!product || !Object.keys(edits).length) return original;
    return composeProduct(product, edits);
  }, [product, original, edits]);
  const ready = custom ? !!element : !!choice && !painting;
  const label = custom ? '自选纹样' : motif.name;
  useEffect(() => {
    if (picking) return;
    let active = true;
    loadProduct(motif, element, enamel).then(next => {
      if (active) setProduct(next);
    }).catch(() => {
      if (!active) return;
      setError('书签样稿加载失败，请重试。');
      setStage('选取元素');
    });
    return () => { active = false; };
  }, [picking, motif, element, enamel]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [stage]);
  const finishBrush = useCallback(() => setPainting(false), []);
  const failBrush = useCallback(() => {
    setPainting(false);
    setChoice(null);
    setError('图片加载失败，请刷新页面后重试。');
  }, []);

  const changeEdits = useCallback((next: Edits) => {
    setEdits(next);
    setExported(false);
    setError('');
  }, []);

  function choose(next: Motif | null) {
    request.current++;
    if (window.location.search) window.history.replaceState(null, '', window.location.pathname);
    setCustom(null);
    setChoice(next);
    setEnamel(0);
    setError('');
    setStage('选取元素');
    setLoading(false);
    setProduct(null);
    setPainting(Boolean(next));
    setReplay(value => value + 1);
    changeEdits({});
  }

  async function upload(file: File) {
    const id = ++request.current;
    const url = URL.createObjectURL(file);
    setError('');
    setLoading(true);
    try {
      const image = await loadImage(url);
      if (id !== request.current) return;
      choose(null);
      setCustom(image);
      setRegions([]);
      setMethod('原色元素');
      setErase(false);
    } catch {
      if (id === request.current) setError('请重新选择 PNG、JPEG 或 WebP 图片。');
    } finally {
      URL.revokeObjectURL(url);
      if (id === request.current) setLoading(false);
    }
  }

  function showProduct() {
    if (!ready || loading) return;
    setError('');
    setProduct(null);
    setReviewed(false);
    changeEdits({});
    setStage(!custom && stage === '选取元素' ? '重绘纹样' : '书签效果');
  }

  function download(format: 'png' | 'psd') {
    if (!product || !rendered) return;
    setError('');
    try {
      const { composite } = rendered;
      const link = document.createElement('a');
      if (format === 'psd') {
        const bytes = writePsd({
          width: composite.width, height: composite.height, canvas: composite,
          children: rendered.layers.map(({ name, left, top, hidden, canvas }) => ({ name, left, top, hidden, canvas })),
        });
        link.href = URL.createObjectURL(new Blob([bytes], { type: 'image/vnd.adobe.photoshop' }));
        setTimeout(() => URL.revokeObjectURL(link.href), 3000);
      } else {
        link.href = composite.toDataURL();
      }
      link.download = (custom ? '纹样' : motif.enamels[enamel] + motif.name) + '书签.' + format;
      link.click();
      setExported(format === 'psd');
    } catch { setError('文件写入失败，请重试。'); }
  }

  function back() {
    if (stage === '局部精修') {
      setReviewed(true);
      setStage('书签效果');
    } else if (!custom && stage === '书签效果') {
      setStage('重绘纹样');
    } else {
      setStage('选取元素');
    }
  }

  const cutout = element
    ? <Pixels canvas={element} label="处理结果" />
    : <img src={assetRoot + motif.id + '.webp'} alt={motif.name + '独立素材'} />;

  if (stage === '局部精修') {
    if (!original || !rendered) return <main role="status" className="p-8 text-center">正在准备书签图层…</main>;
    return <main className="bookmark-studio">
      <BookmarkEditor
        title={(custom ? label : motif.enamels[enamel] + motif.name) + '书签'}
        original={original.composite}
        composite={rendered.composite}
        layers={rendered.layers}
        edits={edits}
        onChange={changeEdits}
        onDownload={download}
        onBack={back}
        message={error || (exported ? '已导出九个独立图层' : '')}
      />
    </main>;
  }

  if (stage === '重绘纹样') {
    return <EnamelChoices motif={motif} value={enamel} select={setEnamel} onBack={back} onGenerate={showProduct} onExit={onExit} />;
  }

  if (stage === '书签效果') {
    return <main className="bookmark-studio">
      {original && rendered ? <BookmarkExecution
        motif={motif}
        enamel={enamel}
        treatment={custom ? method : null}
        cutout={cutout}
        preview={<Pixels canvas={original.composite} label="书签合成预览" />}
        editedPreview={rendered !== original && <Pixels canvas={rendered.composite} label="书签精修预览" />}
        reviewed={reviewed}
        error={error}
        onBack={back}
        onEdit={() => setStage('局部精修')}
        onDownload={() => download('png')}
      /> : <p role="status" className="p-8 text-center">正在准备设计素材…</p>}
    </main>;
  }

  return <main className="bookmark-studio">
    <header className="bookmark-nav">
      {onExit ? (
        <button type="button" className="bookmark-text" onClick={onExit}><ArrowLeft size={16} /> 返回工作台</button>
      ) : (
        <a href="/"><ArrowLeft size={16} /> 返回平台</a>
      )}
      <ol>{stages.filter(item => !custom || item !== '重绘纹样').map(item =>
        <li key={item} aria-current={stage === item ? 'step' : undefined}>{item}</li>)}</ol>
      {custom ? <button onClick={() => choose(null)}>回到示例</button> :
        <label className="bookmark-upload"><Upload size={15} />上传参考图
          <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={event => {
            const file = event.target.files?.[0];
            if (file) void upload(file);
            event.target.value = '';
          }} />
        </label>}
    </header>

    <div className="bookmark-content">
      <h1 className="font-serif-cn">{custom ? '用自己的纹样设计书签' : '从《莲花和鸟》到一枚书签'}</h1>
      <div className="bookmark-layout">
        <section className="bookmark-view">
          {custom ?
            <ManualSelection image={custom} regions={regions} erase={erase} add={region => setRegions(previous => [...previous, region])} /> :
            <PaintingSelection key={replay} motif={choice} onChoose={choose} onComplete={finishBrush} onError={failBrush} />}
          {!custom && <footer>
            <span>清 · 苏州套色木版画，约 1700–1750 年</span>
            <a href="https://www.clevelandart.org/art/2025.118" target="_blank" rel="noreferrer">克利夫兰艺术博物馆 · CC0 ↗</a>
          </footer>}
        </section>

        <aside className="bookmark-panel">
          {!custom && <>
            <h2>想保留哪个元素？</h2>
            <p>点选下方元素或画中对应位置，观看自动涂抹。</p>
            <div className="bookmark-options">{collection.map(item =>
              <button key={item.id} aria-pressed={choice === item} onClick={() => choose(item)}>
                <img src={assetRoot + item.id + '.webp'} alt="" />
                <span>{item.name}<small>{item.detail}</small></span>
                {choice === item && !painting ? <Check size={18} /> : <Brush size={16} />}
              </button>)}</div>
            {choice && <div className="bookmark-extract" role="status">
              <div className="bg-checkerboard">{painting ? <Brush size={20} /> : cutout}</div>
              <div>{painting ? '正在涂抹' + label + '…' : '已提取' + label}
                <button className="bookmark-text" onClick={() => choose(choice)}><RotateCcw size={13} />重播涂抹</button>
              </div>
            </div>}
          </>}

          {custom && <>
            <h2>手动选取参考元素</h2>
            <p>在上传的图片上画圈选取。也可以回到馆藏示例，体验自动涂抹。</p>
            <div className="bookmark-tools">
              <button aria-pressed={!erase} onClick={() => setErase(false)}>圈选 / 补选</button>
              <button aria-pressed={erase} onClick={() => setErase(true)}>擦除选区</button>
              <button disabled={!regions.length} onClick={() => setRegions(regions.slice(0, -1))}>撤销一笔</button>
            </div>
            {element && <>
              <div className="bookmark-custom bg-checkerboard">{cutout}</div>
              <div className="bookmark-tools">{(['原色元素', '轮廓线稿', '对称纹样'] as const).map(value =>
                <button key={value} aria-pressed={method === value} onClick={() => setMethod(value)}>{value}</button>)}</div>
            </>}
          </>}

          <button className="bookmark-next" disabled={!ready || loading} onClick={showProduct}>
            {loading ? '正在载入…' : painting ? '正在自动涂抹…' : !ready ? '选择元素后继续' :
              custom ? '演示 AI 生成自选纹样书签' : '重绘' + label + '纹样'} <ArrowRight size={16} />
          </button>

          {!custom && !choice && <a className="bookmark-text" href="?play=lotus">直接观看 AI 调用演示</a>}

          {error && <p role="alert">{error}</p>}
        </aside>
      </div>
    </div>
  </main>;
}
