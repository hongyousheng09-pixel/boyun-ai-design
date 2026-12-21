import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Bell,
  Check,
  CheckCircle2,
  Clock,
  MessageSquareReply,
  Send,
  X,
} from 'lucide-react';
import type { UserRole, WorkspaceNotification } from '../types';

export function formatDeadlineMeta(dueAt?: string): {
  label: string;
  tone: 'overdue' | 'soon' | 'normal';
} | null {
  if (!dueAt || !dueAt.trim()) return null;
  const normalized = dueAt.trim().replace(' ', 'T');
  const parsed = new Date(normalized.length === 10 ? `${normalized}T18:00:00` : normalized);
  if (Number.isNaN(parsed.getTime())) {
    return { label: `截止 ${dueAt}`, tone: 'normal' };
  }
  const diffMs = parsed.getTime() - Date.now();
  const diffHours = Math.round(diffMs / (1000 * 60 * 60));
  if (diffMs < 0) {
    const overH = Math.max(1, Math.abs(diffHours));
    const overStr = overH >= 24 ? `${Math.ceil(overH / 24)} 天` : `${overH} 小时`;
    return { label: `已超期 ${overStr}（${dueAt}）`, tone: 'overdue' };
  }
  if (diffHours <= 24) {
    return {
      label: diffHours <= 1 ? `不足 1 小时截止（${dueAt}）` : `距截止 ${diffHours} 小时（${dueAt}）`,
      tone: 'soon',
    };
  }
  const days = Math.ceil(diffHours / 24);
  return { label: `${days} 天内截止（${dueAt}）`, tone: 'normal' };
}

interface NotificationCenterProps {
  inbox: WorkspaceNotification[];
  sent: WorkspaceNotification[];
  popupQueue: WorkspaceNotification[];
  drawerOpen: boolean;
  currentRole: UserRole;
  onCloseDrawer: () => void;
  onDismissPopup: (id: string) => void;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onReply: (id: string, replyText: string, resolve: boolean) => Promise<void>;
  onJumpToTask: (taskId: string, nodeId?: string) => void;
}

export const NotificationCenter: React.FC<NotificationCenterProps> = ({
  inbox,
  sent,
  popupQueue,
  drawerOpen,
  currentRole,
  onCloseDrawer,
  onDismissPopup,
  onMarkRead,
  onMarkAllRead,
  onReply,
  onJumpToTask,
}) => {
  const [tab, setTab] = useState<'inbox' | 'deadlines' | 'sent'>('inbox');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyingId, setReplyingId] = useState<string | null>(null);
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  const deadlineItems = inbox.filter((n) => Boolean(n.dueAt) && n.status !== 'resolved');
  const displayed = tab === 'sent' ? sent : tab === 'deadlines' ? deadlineItems : inbox;

  const kindMeta = (n: WorkspaceNotification) => {
    if (n.kind === 'designer_feedback') {
      return {
        label: n.category || '设计师反向反馈',
        badge: 'bg-[#EEF2FF] text-[#3730A3] border-[#C7D2FE]',
        accent: '#4338CA',
      };
    }
    if (n.kind === 'feedback_reply') {
      return {
        label: n.category || '回复确认',
        badge: 'bg-[#E9F3F1] text-[#135B56] border-[#135B56]/20',
        accent: '#135B56',
      };
    }
    return {
      label: n.category || '批注修改提醒',
      badge: n.priority === '高'
        ? 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
        : 'bg-[#FEF9EC] text-[#B45309] border-[#FDE68A]',
      accent: n.priority === '高' ? '#B91C1C' : '#D97706',
    };
  };

  const handleSendReply = async (id: string, preset?: string) => {
    const text = (preset ?? replyDrafts[id] ?? '').trim();
    if (!text) return;
    setSubmittingId(id);
    try {
      await onReply(id, text, true);
      setReplyDrafts((prev) => ({ ...prev, [id]: '' }));
      setReplyingId(null);
      onDismissPopup(id);
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <>
      {/* ==================== TOP-RIGHT REAL-TIME POP-UP REMINDERS ==================== */}
      {popupQueue.length > 0 && (
        <div className="fixed top-4 right-4 z-[85] w-[min(390px,calc(100vw-24px))] space-y-2.5 pointer-events-none">
          {popupQueue.slice(0, 3).map((item) => {
            const km = kindMeta(item);
            const dl = formatDeadlineMeta(item.dueAt);
            const isReplying = replyingId === `pop-${item.id}`;
            return (
              <div
                key={item.id}
                style={{ borderLeftColor: km.accent }}
                className="pointer-events-auto bg-white/98 backdrop-blur-md rounded-2xl shadow-[0_16px_44px_rgba(26,29,28,0.18)] border border-black/10 border-l-4 p-3.5 space-y-2 animate-in fade-in slide-in-from-right-4 duration-200"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold border ${km.badge}`}>
                      {km.label}
                    </span>
                    <span className="text-xs font-semibold text-[#1A1D1C]">{item.senderName}</span>
                    {item.priority === '高' && (
                      <span className="px-1.5 py-0.2 rounded bg-[#B91C1C] text-white text-[9.5px] font-semibold">
                        加急
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onDismissPopup(item.id)}
                    title="稍后查看"
                    className="p-0.5 rounded-lg text-[#8C877E] hover:text-[#1A1D1C] hover:bg-black/5 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {item.taskTitle && (
                  <div className="text-[11px] text-[#656A67] truncate">
                    关联项目：<span className="font-medium text-[#1A1D1C]">{item.taskTitle}</span>
                  </div>
                )}

                <p className="text-xs text-[#2B302E] leading-relaxed bg-[#FAF8F4] rounded-xl px-2.5 py-2 border border-black/[0.05]">
                  {item.content}
                </p>

                {dl && (
                  <div
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10.5px] font-medium ${
                      dl.tone === 'overdue'
                        ? 'bg-[#FEF2F2] text-[#B91C1C]'
                        : dl.tone === 'soon'
                          ? 'bg-[#FEF3C7] text-[#B45309]'
                          : 'bg-[#F2F0EB] text-[#545956]'
                    }`}
                  >
                    {dl.tone === 'overdue' ? (
                      <AlertTriangle className="w-3 h-3" />
                    ) : (
                      <Clock className="w-3 h-3" />
                    )}
                    {dl.label}
                  </div>
                )}

                {isReplying ? (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex flex-wrap gap-1">
                      {(currentRole === 'lead'
                        ? ['收到，已确认', '请按此方向继续深化', '同意延期，注意节点']
                        : ['收到，立即修改', '已按批注改完，请主管复核', '该处工艺需进一步确认']
                      ).map((quick) => (
                        <button
                          key={quick}
                          type="button"
                          onClick={() => setReplyDrafts((prev) => ({ ...prev, [item.id]: quick }))}
                          className="px-2 py-0.5 rounded-md bg-[#F2F0EB] hover:bg-[#E9F3F1] hover:text-[#135B56] text-[10px] text-[#545956] cursor-pointer"
                        >
                          {quick}
                        </button>
                      ))}
                    </div>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={replyDrafts[item.id] || ''}
                        onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void handleSendReply(item.id);
                        }}
                        placeholder="输入反向反馈或回复内容..."
                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-black/15 text-xs outline-none focus:border-[#135B56]"
                      />
                      <button
                        type="button"
                        disabled={submittingId === item.id || !(replyDrafts[item.id] || '').trim()}
                        onClick={() => void handleSendReply(item.id)}
                        className="px-2.5 py-1.5 rounded-lg bg-[#135B56] hover:bg-[#0F4945] text-white text-xs font-medium cursor-pointer disabled:opacity-45"
                      >
                        <Send className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onMarkRead(item.id);
                          onDismissPopup(item.id);
                          onJumpToTask(item.taskId, item.nodeId || undefined);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#135B56] hover:bg-[#0F4945] text-white text-[11px] font-medium cursor-pointer"
                      >
                        前往画布处理
                        <ArrowUpRight className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setReplyingId(`pop-${item.id}`)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FAF8F4] hover:bg-[#E9F3F1] text-[#135B56] border border-[#135B56]/20 text-[11px] font-medium cursor-pointer"
                      >
                        <MessageSquareReply className="w-3 h-3" />
                        {currentRole === 'lead' ? '回复设计师' : '反向反馈'}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onMarkRead(item.id);
                        onDismissPopup(item.id);
                      }}
                      className="text-[11px] text-[#7A7F7C] hover:text-[#1A1D1C] cursor-pointer"
                    >
                      已读
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* ==================== NOTIFICATION & FEEDBACK SLIDE-OVER DRAWER ==================== */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-[80] bg-black/35 backdrop-blur-[1px] flex justify-end"
          onClick={onCloseDrawer}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[460px] h-full bg-white shadow-2xl border-l border-black/10 flex flex-col"
          >
            <div className="px-5 py-4 border-b border-black/[0.07] bg-[#FAF9F6] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-[#135B56]" />
                <span className="text-sm font-bold text-[#1A1D1C]">批注提醒与反向反馈中心</span>
              </div>
              <div className="flex items-center gap-2">
                {inbox.some((n) => !n.isRead) && (
                  <button
                    type="button"
                    onClick={onMarkAllRead}
                    className="text-[11px] text-[#135B56] hover:underline font-medium cursor-pointer"
                  >
                    全部标为已读
                  </button>
                )}
                <button
                  type="button"
                  onClick={onCloseDrawer}
                  className="p-1 rounded-lg hover:bg-black/5 text-[#545956] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="px-5 pt-3 pb-2 border-b border-black/[0.06] flex items-center gap-1.5 text-xs">
              {(
                [
                  { id: 'inbox', label: `收到的提醒 (${inbox.length})` },
                  { id: 'deadlines', label: `带截止时间 (${deadlineItems.length})` },
                  { id: 'sent', label: `我发出的反馈 (${sent.length})` },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`px-3 py-1.5 rounded-lg font-medium cursor-pointer transition-colors ${
                    tab === t.id
                      ? 'bg-[#135B56] text-white'
                      : 'text-[#545956] hover:bg-black/[0.04]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {displayed.length === 0 ? (
                <div className="py-16 text-center text-xs text-[#8C877E] space-y-1.5">
                  <CheckCircle2 className="w-8 h-8 mx-auto text-[#135B56]/35" />
                  <div>当前暂无{tab === 'sent' ? '发出的反馈记录' : tab === 'deadlines' ? '待处理截止项' : '新提醒'}</div>
                </div>
              ) : (
                displayed.map((item) => {
                  const km = kindMeta(item);
                  const dl = formatDeadlineMeta(item.dueAt);
                  const isSentTab = tab === 'sent';
                  const openReply = replyingId === item.id;
                  return (
                    <div
                      key={item.id}
                      className={`rounded-2xl border p-3.5 space-y-2 transition-colors ${
                        !isSentTab && !item.isRead
                          ? 'bg-[#F4F8F7]/70 border-[#135B56]/25'
                          : 'bg-white border-black/[0.08]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {!isSentTab && !item.isRead && (
                            <span className="w-2 h-2 rounded-full bg-[#B91C1C]" />
                          )}
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${km.badge}`}>
                            {km.label}
                          </span>
                          <span className="text-xs font-semibold text-[#1A1D1C]">
                            {isSentTab ? `发给 ${item.recipientName || '主管'}` : item.senderName}
                          </span>
                          {item.status === 'resolved' && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] text-[#135B56] bg-[#E9F3F1] px-1.5 py-0.2 rounded-full">
                              <Check className="w-2.5 h-2.5" /> 已处理
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-[#8C877E] font-mono shrink-0">{item.createdAt}</span>
                      </div>

                      {item.taskTitle && (
                        <div className="text-[11px] text-[#656A67]">
                          项目：<span className="font-medium text-[#1A1D1C]">{item.taskTitle}</span>
                        </div>
                      )}

                      <p className="text-xs text-[#2B302E] leading-relaxed bg-[#FAF8F4] rounded-xl px-3 py-2">
                        {item.content}
                      </p>

                      {dl && (
                        <div
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10.5px] font-medium ${
                            dl.tone === 'overdue'
                              ? 'bg-[#FEF2F2] text-[#B91C1C]'
                              : dl.tone === 'soon'
                                ? 'bg-[#FEF3C7] text-[#B45309]'
                                : 'bg-[#F2F0EB] text-[#545956]'
                          }`}
                        >
                          <Clock className="w-3 h-3" />
                          {dl.label}
                        </div>
                      )}

                      {item.replyText && (
                        <div className="text-[11px] bg-[#E9F3F1]/65 text-[#135B56] rounded-xl px-3 py-2 border border-[#135B56]/15">
                          <span className="font-semibold">{item.repliedBy || '对方'} 回复：</span>
                          {item.replyText}
                          {item.repliedAt && (
                            <span className="ml-2 text-[10px] opacity-70">{item.repliedAt}</span>
                          )}
                        </div>
                      )}

                      {openReply ? (
                        <div className="flex gap-1.5 pt-1">
                          <input
                            type="text"
                            value={replyDrafts[item.id] || ''}
                            onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void handleSendReply(item.id);
                            }}
                            placeholder="输入回复 / 反馈说明..."
                            className="flex-1 px-2.5 py-1.5 rounded-lg border border-black/15 text-xs outline-none focus:border-[#135B56]"
                          />
                          <button
                            type="button"
                            disabled={submittingId === item.id || !(replyDrafts[item.id] || '').trim()}
                            onClick={() => void handleSendReply(item.id)}
                            className="px-3 py-1.5 rounded-lg bg-[#135B56] text-white text-xs font-medium cursor-pointer disabled:opacity-45"
                          >
                            发送
                          </button>
                          <button
                            type="button"
                            onClick={() => setReplyingId(null)}
                            className="px-2 py-1.5 rounded-lg text-xs text-[#656A67] hover:bg-black/5 cursor-pointer"
                          >
                            取消
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              if (!isSentTab && !item.isRead) onMarkRead(item.id);
                              onCloseDrawer();
                              onJumpToTask(item.taskId, item.nodeId || undefined);
                            }}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#135B56] hover:underline cursor-pointer"
                          >
                            前往项目画布
                            <ArrowUpRight className="w-3 h-3" />
                          </button>
                          {!isSentTab && (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setReplyingId(item.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FAF8F4] hover:bg-[#E9F3F1] text-[#135B56] text-[11px] font-medium border border-[#135B56]/18 cursor-pointer"
                              >
                                <MessageSquareReply className="w-3 h-3" />
                                {currentRole === 'lead' ? '回复' : '反向反馈'}
                              </button>
                              {!item.isRead && (
                                <button
                                  type="button"
                                  onClick={() => onMarkRead(item.id)}
                                  className="text-[11px] text-[#7A7F7C] hover:text-[#1A1D1C] cursor-pointer"
                                >
                                  标为已读
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
