import React, { useState } from 'react';
import {
  Check,
  Download,
  Film,
  Grid,
  Images,
  MessageSquarePlus,
  Package,
  Paintbrush,
  Send,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import type { DesignTask, RevisionNote } from '../types';
import { StudioSelect } from './StudioSelect';

export type HandoffTarget = 'inpaint' | 'multiview' | 'packaging' | 'video' | 'psd';

export interface ProjectAssetItem {
  id: string;
  label: string;
  tag: string;
  url: string;
  isLineart?: boolean;
  isTypography?: boolean;
}

interface ProjectAssetDrawerProps {
  open: boolean;
  initialTab?: 'assets' | 'notes';
  task: DesignTask;
  assets: ProjectAssetItem[];
  revisionNotes: RevisionNote[];
  currentUserName: string;
  onClose: () => void;
  onHandoff: (target: HandoffTarget, asset: ProjectAssetItem) => void;
  onPreviewImage: (src: string, title: string) => void;
  onAddRevisionNote: (source: string, content: string) => void;
  onToggleRevisionResolved: (noteId: string) => void;
  onDeleteRevisionNote: (noteId: string) => void;
  onApplyRevisionToCurrentStep: (note: RevisionNote) => void;
}

export const ProjectAssetDrawer: React.FC<ProjectAssetDrawerProps> = ({
  open,
  initialTab = 'assets',
  task,
  assets,
  revisionNotes,
  currentUserName,
  onClose,
  onHandoff,
  onPreviewImage,
  onAddRevisionNote,
  onToggleRevisionResolved,
  onDeleteRevisionNote,
  onApplyRevisionToCurrentStep,
}) => {
  const [tab, setTab] = useState<'assets' | 'notes'>(initialTab);
  const [source, setSource] = useState('主管批注');
  const [content, setContent] = useState('');

  if (!open) return null;

  const unresolvedCount = revisionNotes.filter((n) => !n.resolved).length;

  const handleSubmitNote = () => {
    const trimmed = content.trim();
    if (!trimmed) return;
    onAddRevisionNote(source, trimmed);
    setContent('');
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/20 backdrop-blur-[1px] flex justify-end"
      onClick={onClose}
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        className="w-[370px] max-w-[92vw] h-full bg-[#FCFBF8] border-l border-[#1C1917]/[0.1] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-[#1C1917]/[0.07] bg-white flex items-center justify-between">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#1A1816] truncate">
              本项目素材池与修改批注
            </div>
            <div className="text-[10.5px] text-[#8C877E] truncate mt-0.5">
              {task.code} · {task.title}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[#F3F0E9] text-[#7A756D] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Clean 2-Tab Switcher */}
        <div className="px-4 pt-3 pb-2 border-b border-[#1C1917]/[0.06] bg-[#FAF8F4]">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#EFECE5]">
            <button
              type="button"
              onClick={() => setTab('assets')}
              className={`py-1.5 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                tab === 'assets'
                  ? 'bg-white text-[#135B56] shadow-xs'
                  : 'text-[#6E6A63] hover:text-[#1A1816]'
              }`}
            >
              <Images className="w-3.5 h-3.5" />
              项目素材池 ({assets.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('notes')}
              className={`py-1.5 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                tab === 'notes'
                  ? 'bg-white text-[#135B56] shadow-xs'
                  : 'text-[#6E6A63] hover:text-[#1A1816]'
              }`}
            >
              <MessageSquarePlus className="w-3.5 h-3.5" />
              修改批注 {unresolvedCount > 0 ? `(${unresolvedCount})` : ''}
            </button>
          </div>
        </div>

        {/* Body */}
        {tab === 'assets' ? (
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            <p className="text-[11px] text-[#7A756D] leading-relaxed">
              当前项目各步骤产出的全部图稿都在这里，点卡片下方按钮可直接把任意一张图送去下一步当底图或单下独立 PSD。
            </p>
            {assets.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#8C877E]">当前项目暂无产出图稿</div>
            ) : (
              assets.map((item) => (
                <div
                  key={item.id}
                  className="p-2.5 rounded-2xl bg-white border border-[#1C1917]/[0.08] space-y-2.5 shadow-[0_1px_4px_rgba(28,25,23,0.03)]"
                >
                  <div className="flex items-center gap-2.5">
                    <img
                      src={item.url}
                      alt={item.label}
                      onClick={() => onPreviewImage(item.url, `${item.tag} · ${item.label}`)}
                      className="w-14 h-14 rounded-xl object-cover border border-black/[0.06] bg-[#FAF8F4] shrink-0 cursor-zoom-in"
                    />
                    <div className="min-w-0 flex-1">
                      <span className="inline-block px-1.5 py-0.5 rounded bg-[#E9F3F1] text-[#135B56] text-[10px] font-medium">
                        {item.tag}
                      </span>
                      <div className="text-xs font-semibold text-[#1A1816] truncate mt-1">
                        {item.label}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1 pt-1 border-t border-[#1C1917]/[0.05]">
                    <button
                      type="button"
                      onClick={() => {
                        onHandoff('inpaint', item);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#F5F3EE] hover:bg-[#E9F3F1] hover:text-[#135B56] text-[10.5px] font-medium text-[#4B4843] cursor-pointer transition-colors"
                    >
                      <Paintbrush className="w-3 h-3" /> 局部重绘
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onHandoff('multiview', item);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#F5F3EE] hover:bg-[#E9F3F1] hover:text-[#135B56] text-[10.5px] font-medium text-[#4B4843] cursor-pointer transition-colors"
                    >
                      <Grid className="w-3 h-3" /> 出三视图
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onHandoff('packaging', item);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#F5F3EE] hover:bg-[#E9F3F1] hover:text-[#135B56] text-[10.5px] font-medium text-[#4B4843] cursor-pointer transition-colors"
                    >
                      <Package className="w-3 h-3" /> {item.isTypography ? '贴到包装' : '延包装'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onHandoff('video', item);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#F5F3EE] hover:bg-[#E9F3F1] hover:text-[#135B56] text-[10.5px] font-medium text-[#4B4843] cursor-pointer transition-colors"
                    >
                      <Film className="w-3 h-3" /> 做视频
                    </button>
                    <button
                      type="button"
                      onClick={() => onHandoff('psd', item)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#1C1917]/[0.1] bg-white hover:border-[#135B56] hover:text-[#135B56] text-[10.5px] font-medium text-[#5C5954] cursor-pointer transition-colors"
                    >
                      <Download className="w-3 h-3" /> 单下 PSD
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        ) : (
          <div className="flex-1 flex flex-col overflow-hidden">
            {/* Direct Real Input Form: Lead or Designer logs real feedback with attribution */}
            <div className="p-4 border-b border-[#1C1917]/[0.07] bg-white space-y-2.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-[#5C5954]">
                  提交人：<span className="text-[#1A1816] font-semibold">{currentUserName}</span>
                </span>
                <StudioSelect
                  value={source}
                  onChange={setSource}
                  size="sm"
                  className="w-[116px]"
                  options={[
                    { value: '主管批注', label: '主管批注' },
                    { value: '博物馆意见', label: '博物馆意见' },
                    { value: '样品反馈', label: '样品反馈' },
                    { value: '设计复盘', label: '设计复盘' },
                  ]}
                />
              </div>
              <textarea
                rows={2}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSubmitNote();
                  }
                }}
                placeholder="主管直接提批注，或设计师登记馆方微信/会议修改意见（回车提交）..."
                className="w-full p-2.5 rounded-xl border border-[#1C1917]/[0.1] bg-[#FAF8F4] text-xs leading-relaxed focus:outline-none focus:border-[#135B56] resize-none"
              />
              <button
                type="button"
                disabled={!content.trim()}
                onClick={handleSubmitNote}
                className="w-full py-2 rounded-xl bg-[#135B56] hover:bg-[#0D4642] text-white text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 transition-colors"
              >
                <Send className="w-3.5 h-3.5" />
                提交修改意见
              </button>
            </div>

            {/* Real Notes List (Zero fake defaults!) */}
            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {revisionNotes.length === 0 ? (
                <div className="py-10 text-center space-y-1.5">
                  <div className="text-xs font-medium text-[#5C5954]">暂无修改批注</div>
                  <p className="text-[11px] text-[#8C877E] leading-relaxed">
                    设计主管审图时可直接在此录入批注，或由设计师把博物馆 / 领导线下反馈登记为待办修改项。
                  </p>
                </div>
              ) : (
                revisionNotes.map((note) => (
                  <div
                    key={note.id}
                    className={`p-3 rounded-2xl border text-xs space-y-2 ${
                      note.resolved
                        ? 'bg-[#F7F5EF]/70 border-[#1C1917]/[0.05] opacity-65'
                        : 'bg-white border-[#1C1917]/[0.09] shadow-xs'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="px-1.5 py-0.5 rounded bg-[#E9F3F1] text-[#135B56] text-[10px] font-medium">
                          {note.source}
                        </span>
                        <span className="text-[10.5px] font-medium text-[#5C5954]">
                          {note.author || '团队成员'}
                        </span>
                        <span className="text-[10px] font-mono text-[#8C877E]">
                          {note.versionRef}
                        </span>
                        {note.createdAt && (
                          <span className="text-[10px] text-[#9C968E]">{note.createdAt}</span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteRevisionNote(note.id)}
                        title="删除"
                        className="p-1 text-[#9C968E] hover:text-[#B91C1C] cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                    <p
                      className={`text-[11.5px] leading-relaxed ${
                        note.resolved ? 'line-through text-[#8C877E]' : 'text-[#1A1816]'
                      }`}
                    >
                      {note.content}
                    </p>
                    <div className="flex items-center justify-end gap-1.5 pt-0.5">
                      {!note.resolved && (
                        <button
                          type="button"
                          onClick={() => {
                            onApplyRevisionToCurrentStep(note);
                            onClose();
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#E9F3F1] hover:bg-[#DCECE9] text-[#135B56] text-[11px] font-medium cursor-pointer"
                        >
                          <Wand2 className="w-3 h-3" /> 带入当前步修改
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onToggleRevisionResolved(note.id)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#1C1917]/[0.1] bg-white hover:bg-[#F5F3EE] text-[11px] text-[#5C5954] cursor-pointer"
                      >
                        <Check className="w-3 h-3" /> {note.resolved ? '重新打开' : '标为已改'}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </aside>
    </div>
  );
};
