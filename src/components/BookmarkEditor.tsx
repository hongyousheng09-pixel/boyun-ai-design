import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft, Check, ChevronDown, Download, Eye, EyeOff, Layers, LoaderCircle,
  MousePointer2, RotateCcw, Send, Sparkles, Undo2, X,
} from 'lucide-react';
import { defaultStyle, pickLayer, scaleRanges, type Edits, type PartId, type RenderLayer } from '../utils/bookmarkStudio';
import { interpretEdit, swatches, type EditProposal } from '../utils/bookmarkEdits';
import './BookmarkEditor.css';

interface EditorProps {
  title: string;
  original: HTMLCanvasElement;
  composite: HTMLCanvasElement;
  layers: RenderLayer[];
  edits: Edits;
  onChange: (next: Edits) => void;
  onDownload: (format: 'png' | 'psd') => void;
  onBack: () => void;
  message: string;
}

export function Pixels({ canvas, label }: { canvas: HTMLCanvasElement; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const target = ref.current!;
    target.width = canvas.width;
    target.height = canvas.height;
    target.getContext('2d')!.drawImage(canvas, 0, 0);
  }, [canvas]);
  return <canvas ref={ref} aria-label={label} />;
}

const steps = ['视觉定位', '读取蒙版', 'PS 调整', '预览'];

export function BookmarkEditor({ title, original, composite, layers, edits, onChange, onDownload, onBack, message }: EditorProps) {
  const [selection, select] = useState<PartId>('bead');
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const [compare, setCompare] = useState(false);
  const [history, setHistory] = useState<Edits[]>([]);
  const [proposal, setProposal] = useState<EditProposal | null>(null);
  const [step, setStep] = useState(0);
  const [showLayers, setShowLayers] = useState(true);
  const lastDrag = useRef<Edits | null>(null);
  const before = useRef<Edits>({});
  const layer = layers.find(item => item.id === selection)!;
  const style = edits[selection] ?? defaultStyle;
  const range = scaleRanges[selection];
  const maskOnly = selection === 'paper' || selection === 'shadow';
  const ready = step === steps.length - 1;
  const busy = !!proposal && !ready;
  const locked = !!proposal || compare;
  const display = compare ? original : composite;

  useEffect(() => {
    if (!busy) return;
    const timer = window.setTimeout(() => {
      if (step === steps.length - 2 && proposal) onChange(proposal.edits);
      setStep(step + 1);
    }, 570);
    return () => window.clearTimeout(timer);
  }, [busy, step, proposal, onChange]);

  function remember(previous: Edits) {
    setHistory(items => [...items.slice(-39), previous]);
  }

  function edit(next: Edits) {
    if (locked) return;
    if (lastDrag.current === null) remember(edits);
    onChange(next);
    setNote('');
  }

  function undo() {
    if (!history.length || locked) return;
    onChange(history[history.length - 1]);
    setHistory(history.slice(0, -1));
    setNote('已撤销上一次修改');
  }

  function preview(request: string) {
    if (!request.trim() || locked) return;
    setText(request);
    const parsed = interpretEdit(request, selection, edits);
    if (typeof parsed === 'string') {
      setNote(parsed);
      return;
    }
    before.current = edits;
    select(parsed.id);
    setNote('');
    setStep(0);
    setProposal(parsed);
  }

  function resolve(accept: boolean) {
    if (accept) {
      remember(before.current);
      setNote('已采用 · ' + layer.name + ' ' + proposal?.summary);
      setText('');
    } else {
      onChange(before.current);
      setNote('已取消本次修改');
    }
    setCompare(false);
    setProposal(null);
  }

  return <section className="piece-editor" aria-label="局部精修">
    <header>
      <button onClick={onBack} disabled={!!proposal}><ArrowLeft size={16} />返回效果图</button>
      <h1>{title} · 局部精修</h1>
      <button disabled={!history.length || locked} onClick={undo}><Undo2 size={15} />撤销</button>
      <button disabled={locked} onClick={() => onDownload('png')}>下载 PNG</button>
      <button className="bookmark-next" disabled={locked} onClick={() => onDownload('psd')}>
        <Download size={15} />导出分层 PSD
      </button>
    </header>
    <div className="piece-layout">
      <div className="piece-stage">
        <div className="piece-toolbar">
          <span><MousePointer2 size={15} />点击画面选取部件</span>
          <label><input type="checkbox" checked={compare} disabled={busy}
            onChange={event => setCompare(event.target.checked)} /> 查看初稿</label>
        </div>
        <div className="piece-board">
          <div className="piece-image bg-checkerboard" onClick={event => {
            if (locked) return;
            const box = event.currentTarget.getBoundingClientRect();
            const found = pickLayer(layers, (event.clientX - box.left) * display.width / box.width,
              (event.clientY - box.top) * display.height / box.height);
            if (found) select(found);
            setNote(found ? '' : '请点选书签上的部件，或从图层面板选择。');
          }}>
            <Pixels canvas={display} label="书签合成预览" />
            {!maskOnly && !compare && !layer.hidden && <span className="piece-outline" style={{
              left: layer.left / 12 + '%', top: layer.top / 13.6 + '%',
              width: layer.canvas.width / 12 + '%', height: layer.canvas.height / 13.6 + '%',
            }} />}
          </div>
        </div>
        <footer><span>{compare ? '初稿' : proposal && ready ? '待确认的修改' : '当前设计'}</span>
          <span role="status">{message || '1200 × 1360 px'}</span>
        </footer>
      </div>

      <aside className="piece-inspector">
        <form onSubmit={(event: FormEvent) => {
          event.preventDefault();
          preview(text);
        }} className="piece-assistant">
          <h2><Sparkles size={16} />AI 局部修改 <small>本地模拟</small></h2>
          <div className="piece-command">
            <input aria-label="修改要求" placeholder="把挂坠珠子换成翡翠绿" value={text} disabled={locked}
              onChange={event => setText(event.target.value)} />
            <button type="submit" aria-label="预览修改" disabled={locked || !text.trim()}><Send size={15} /></button>
          </div>
          {proposal ? <>
            <div className="piece-process" role="status">
              {steps.map((item, index) => <span key={item} data-active={index <= step}>
                {busy && index === step ? <LoaderCircle size={12} className="animate-spin" /> :
                  index <= step && <Check size={12} />}{item}
              </span>)}
            </div>
            <p>{layer.name} · {proposal.summary}</p>
            <div className="piece-actions">
              <button type="button" onClick={() => resolve(false)}><X size={14} />取消</button>
              <button type="button" className="bookmark-next" disabled={!ready || compare}
                onClick={() => resolve(true)}><Check size={14} />采用修改</button>
            </div>
          </> : <>
            <div className="piece-examples">
              {['珠子换成翡翠绿', '流苏改成酒红', '纹样缩小20%'].map(item =>
                <button key={item} type="button" disabled={compare} onClick={() => preview(item)}>{item}</button>)}
            </div>
            {note && <p role="status">{note}</p>}
          </>}
        </form>

        <section className="piece-properties">
          <div className="piece-zoom bg-checkerboard">
            <Pixels canvas={layer.canvas} label={layer.name + '局部预览'} />
          </div>
          <div>
            <h2>{layer.name}{layer.hidden && ' · 已隐藏'}
              <button disabled={locked} onClick={() => edit({ ...edits, [selection]: defaultStyle })}>
                <RotateCcw size={13} />还原
              </button>
            </h2>
            {maskOnly ? <p>点击图层旁的眼睛切换显隐。</p> : <fieldset disabled={locked || layer.hidden}>
              <div className="bookmark-swatches">
                {swatches.map(([name, value]) => <button key={name} title={name} aria-label={name}
                  aria-pressed={style.tint === value} style={{ backgroundColor: value || '#f7f5ef' }}
                  onClick={() => edit({ ...edits, [selection]: { ...style, tint: value } })}>
                  {!value ? '原' : style.tint === value && <Check size={13} />}
                </button>)}
                <input type="color" aria-label="自定义颜色" value={style.tint || '#108259'}
                  onChange={event => edit({ ...edits, [selection]: { ...style, tint: event.target.value } })} />
              </div>
              {range && <label>大小
                <input type="range" min={range[0]} max={range[1]} value={style.scale}
                  onPointerDown={event => {
                    lastDrag.current = edits;
                    event.currentTarget.setPointerCapture(event.pointerId);
                  }}
                  onLostPointerCapture={() => {
                    if (lastDrag.current && lastDrag.current !== edits) remember(lastDrag.current);
                    lastDrag.current = null;
                  }}
                  onChange={event => edit({ ...edits, [selection]: { ...style, scale: Number(event.target.value) } })} />
                <output>{style.scale}%</output>
              </label>}
            </fieldset>}
          </div>
        </section>

        <section className="piece-layers">
          <button className="piece-toggle" aria-expanded={showLayers} onClick={() => setShowLayers(!showLayers)}>
            <Layers size={16} />图层 · {layers.length}<ChevronDown size={16} />
          </button>
          {showLayers && <div>
            {layers.slice().reverse().map(item => {
              const settings = edits[item.id] ?? defaultStyle;
              return <div key={item.id} className="piece-row" data-selected={selection === item.id}>
                <button aria-label={(item.hidden ? '显示' : '隐藏') + item.name}
                  disabled={locked} onClick={() => {
                    select(item.id);
                    edit({ ...edits, [item.id]: { ...settings, hidden: !item.hidden } });
                  }}>{item.hidden ? <EyeOff size={15} /> : <Eye size={15} />}</button>
                <button disabled={locked} aria-label={item.name} aria-pressed={selection === item.id}
                  onClick={() => { select(item.id); setNote(''); }}>
                  <span className="bg-checkerboard"><Pixels canvas={item.canvas} label={item.name + '缩略图'} /></span>
                  {item.name}
                  {settings.scale !== 100 && <small>{settings.scale}%</small>}
                  {settings.tint && <i style={{ background: settings.tint }} />}
                </button>
              </div>;
            })}
          </div>}
        </section>
      </aside>
    </div>
  </section>;
}
