import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ArrowLeft, Check, ChevronDown, CircleCheck, FastForward, ListChecks, LoaderCircle,
  Pause, Play, RotateCcw, Sparkles,
} from 'lucide-react';
import { usePlayback } from '../utils/usePlayback';
import './BookmarkExecution.css';

export interface ExecutionStep {
  tool: string;
  title: string;
  icon: ReactNode;
  active: string | ((progress: number) => string);
  summary: string;
  detail: string;
  duration: number;
}

export interface ExecutionScript {
  request: string;
  plan: string;
  result: string;
  steps: ExecutionStep[];
}

interface ExecutionProps {
  title: string;
  backLabel: string;
  script: ExecutionScript;
  attachments: ReactNode;
  reviewed?: boolean;
  onBack: () => void;
  onFinish?: () => void;
  children: (state: { finished: number; progress: number; done: boolean }) => ReactNode;
}

const introTime = 2800;
const wrapTime = 1800;

function streamed(text: string, elapsed: number, duration: number) {
  const fraction = Math.min(1, Math.max(0, elapsed / duration));
  return text.slice(0, Math.ceil(text.length * fraction));
}

export function DesignExecution({
  title, backLabel, script, attachments, reviewed, onBack, onFinish, children,
}: ExecutionProps) {
  const { steps, callsEnd } = useMemo(() => {
    let end = introTime;
    const steps = script.steps.map(step => {
      const start = end;
      end += step.duration;
      return { ...step, start };
    });
    return { steps, callsEnd: end };
  }, [script]);
  const total = callsEnd + wrapTime;
  const { time, paused, playing, done, setPaused, restart, skip } = usePlayback(total, reviewed);
  const [folded, setFolded] = useState(false);
  const [closed, setClosed] = useState<string[]>([]);
  const thread = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const lastScroll = useRef(0);

  useEffect(() => {
    if (!done || !onFinish) return;
    const timer = window.setTimeout(onFinish, 2500);
    return () => window.clearTimeout(timer);
  }, [done, onFinish]);

  const calls = steps.map(step => {
    const elapsed = time - step.start;
    const status = elapsed < 0 ? 'waiting' : elapsed >= step.duration ? 'done' : 'running';
    return { ...step, elapsed, status };
  });
  const finished = calls.filter(step => step.status === 'done').length;
  const active = calls.find(step => step.status === 'running');
  const progress = active ? active.elapsed / active.duration : 0;
  const current = typeof active?.active === 'function' ? active.active(progress) : active?.active;
  const live = current ?? (time < introTime ? '正在梳理设计要求' : '正在汇总设计成果');
  const status = done ? '已完成' : paused ? '已暂停' : '执行中';
  useEffect(() => {
    const panel = thread.current;
    if (!panel || !follow.current) return;
    const target = panel.querySelector(time < introTime ? '.execution-plan' : '[data-state="running"]');
    if (!target) {
      panel.scrollTop = panel.scrollHeight;
      return;
    }
    const overflow = target.getBoundingClientRect().bottom - panel.getBoundingClientRect().bottom;
    if (overflow > -16) panel.scrollTop += overflow + 16;
  }, [time, folded, closed]);

  function replay() {
    restart();
    setFolded(false);
    setClosed([]);
    follow.current = true;
    lastScroll.current = 0;
    if (thread.current) thread.current.scrollTop = 0;
  }

  return <div className="bookmark-execution">
    <div className="execution-heading">
      <button onClick={onBack}><ArrowLeft size={15} /> {backLabel}</button>
      <h1>{title}</h1>
      <span className="execution-status" role="status">
        {playing ? <LoaderCircle className="animate-spin" size={14} /> : done ? <CircleCheck size={14} /> : <Pause size={13} />}
        {status}
      </span>
      <span className="execution-demo">本地模拟 · {onFinish ? '项目回放' : '预制素材'}</span>
    </div>

    <div className="execution-layout">
      <section className="execution-chat" aria-label="设计对话">
        <div className="execution-thread" ref={thread} onScroll={event => {
          const panel = event.currentTarget;
          if (panel.scrollHeight - panel.scrollTop - panel.clientHeight < 36) follow.current = true;
          else if (panel.scrollTop < lastScroll.current) follow.current = false;
          lastScroll.current = panel.scrollTop;
        }}>
          <div className="execution-attachments">{attachments}</div>
          <p className="execution-request">{script.request}</p>
          <div className="execution-agent"><Sparkles size={17} />博韵设计助手<span>文创产品设计</span></div>
          <div className="execution-plan">
            <strong>执行计划</strong>
            <p className={playing && time < introTime ? 'typing' : ''}>
              {streamed(script.plan, time, introTime - 300)}
            </p>
          </div>
          <div className="execution-calls">
            <button className="execution-group" aria-expanded={!folded} onClick={() => setFolded(!folded)}>
              <ListChecks size={16} /> 调用过程
              <span>{finished} / {calls.length} 步</span>
              <ChevronDown size={15} />
            </button>
            {!folded && <ol>{calls.map(step => {
              const running = step.status === 'running';
              const pending = step.status === 'waiting';
              const expanded = !pending && !closed.includes(step.title);
              const detail = running ? streamed(step.detail, step.elapsed, step.duration * .84) : step.detail;
              return <li key={step.title} data-state={step.status}>
                <button className="execution-row" disabled={pending} aria-expanded={expanded} onClick={() => {
                  setClosed(previous => expanded ? [...previous, step.title] : previous.filter(item => item !== step.title));
                }}>
                  <span className="execution-tool">{step.icon}
                    {step.status === 'done' && <Check size={12} />}
                  </span>
                  <span className="execution-name"><b>{step.tool} · {step.title}</b>
                    {!pending && <small>{running ? current : step.summary}</small>}
                  </span>
                  {running && playing && <LoaderCircle className="animate-spin" size={14} />}
                  <span className="execution-time">{pending ? '待执行' : running && paused ? '已暂停'
                    : (Math.min(step.elapsed, step.duration) / 1000).toFixed(1) + 's'}</span>
                  {!pending && <ChevronDown size={14} />}
                </button>
                {expanded && <div className={'execution-detail' + (running && playing ? ' typing' : '')}>{detail}</div>}
              </li>;
            })}</ol>}
          </div>
          {time >= callsEnd && <p className={'execution-reply' + (playing ? ' typing' : '')}>
            {streamed(script.result, time - callsEnd, wrapTime)}
          </p>}
        </div>
        <div className="execution-controls">
          <div className="execution-live" aria-live="polite">
            <i className={playing ? 'live' : ''} />{done ? '已完成全部步骤' : paused ? '演示已暂停' : live}
          </div>
          <span className="execution-timer">{Math.floor(time / 1000)} 秒</span>
          {!done && <button onClick={() => setPaused(!paused)}>
            {paused ? <Play size={14} /> : <Pause size={14} />}{paused ? '继续' : '暂停'}
          </button>}
          {done ? <button onClick={replay}><RotateCcw size={14} /> 重播过程</button> :
            <button onClick={onFinish ?? (() => { follow.current = true; skip(); })}><FastForward size={14} /> 跳至结果</button>}
        </div>
      </section>

      <aside className="execution-preview">{children({ finished, progress, done })}</aside>
    </div>
  </div>;
}
