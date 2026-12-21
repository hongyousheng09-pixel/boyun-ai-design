import React, { Suspense, lazy, useEffect, useState } from 'react';
import {
  FolderKanban,
  Wand2,
  BookOpen,
  Users,
  Cpu,
  CheckCircle2,
  ChevronRight,
  Layers,
  LogOut,
  KeyRound,
  X,
  Loader2,
  Bell,
} from 'lucide-react';
import type {
  AIModelConfig,
  DesignStage,
  DesignTask,
  KnowledgeAsset,
  ModelId,
  NavTab,
  PilotDesigner,
  StageRoutingRule,
  TaskStatus,
  UserRole,
  WorkspaceNotification,
} from './types';
import { api, clearAuthToken, getAuthToken, type AiCallLogRecord, type RuntimeMetrics } from './api';
import { LoginView } from './components/LoginView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { NotificationCenter } from './components/NotificationCenter';

const TaskDispatchView = lazy(() =>
  import('./components/TaskDispatchView').then((m) => ({ default: m.TaskDispatchView }))
);
const WorkbenchView = lazy(() =>
  import('./components/WorkbenchView').then((m) => ({ default: m.WorkbenchView }))
);
const KnowledgeBaseView = lazy(() =>
  import('./components/KnowledgeBaseView').then((m) => ({ default: m.KnowledgeBaseView }))
);
const TeamView = lazy(() =>
  import('./components/TeamView').then((m) => ({ default: m.TeamView }))
);
const PilotMetricsView = lazy(() =>
  import('./components/PilotMetricsView').then((m) => ({ default: m.PilotMetricsView }))
);

export function App() {
  const [authChecked, setAuthChecked] = useState(false);
  const [currentUser, setCurrentUser] = useState<PilotDesigner | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>(() => {
    try {
      const saved = sessionStorage.getItem('boyun_nav_tab') as NavTab | null;
      return saved && ['tasks', 'workbench', 'knowledge', 'team', 'models'].includes(saved)
        ? saved
        : 'tasks';
    } catch {
      return 'tasks';
    }
  });

  const [tasks, setTasks] = useState<DesignTask[]>([]);
  const [designers, setDesigners] = useState<PilotDesigner[]>([]);
  const [groups, setGroups] = useState<string[]>([]);
  const [initialTaskDesignerFilter, setInitialTaskDesignerFilter] = useState<string>('all');
  const [activeTaskId, setActiveTaskId] = useState<string>(() => {
    try {
      return sessionStorage.getItem('boyun_active_task') || '';
    } catch {
      return '';
    }
  });
  const [workbenchViewMode, setWorkbenchViewMode] = useState<'hub' | 'editor'>(() => {
    try {
      return sessionStorage.getItem('boyun_wb_mode') === 'editor' ? 'editor' : 'hub';
    } catch {
      return 'hub';
    }
  });
  const [activeStage, setActiveStage] = useState<DesignStage>(() => {
    try {
      const saved = sessionStorage.getItem('boyun_active_stage') as DesignStage | null;
      return saved && ['lineart', 'concept', 'deepen', 'archive'].includes(saved)
        ? saved
        : 'lineart';
    } catch {
      return 'lineart';
    }
  });

  useEffect(() => {
    try {
      sessionStorage.setItem('boyun_nav_tab', activeTab);
      sessionStorage.setItem('boyun_wb_mode', workbenchViewMode);
      sessionStorage.setItem('boyun_active_stage', activeStage);
      if (activeTaskId) sessionStorage.setItem('boyun_active_task', activeTaskId);
    } catch {
      // ignore storage errors
    }
  }, [activeTab, workbenchViewMode, activeStage, activeTaskId]);

  const [knowledge, setKnowledge] = useState<KnowledgeAsset[]>([]);
  const [totalKnowledgeCount, setTotalKnowledgeCount] = useState<number>(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [models, setModels] = useState<AIModelConfig[]>([]);
  const [routingRules, setRoutingRules] = useState<StageRoutingRule[]>([]);
  const [callLogs, setCallLogs] = useState<AiCallLogRecord[]>([]);
  const [runtimeMetrics, setRuntimeMetrics] = useState<RuntimeMetrics | undefined>(undefined);
  const [notifInbox, setNotifInbox] = useState<WorkspaceNotification[]>([]);
  const [notifSent, setNotifSent] = useState<WorkspaceNotification[]>([]);
  const [notifUnreadCount, setNotifUnreadCount] = useState<number>(0);
  const [notifDrawerOpen, setNotifDrawerOpen] = useState<boolean>(false);
  const [popupQueue, setPopupQueue] = useState<WorkspaceNotification[]>([]);

  const refreshNotifications = async (popUnreadOnInitial = false) => {
    try {
      const res = await api.getNotifications();
      setNotifInbox(res.inbox || []);
      setNotifSent(res.sent || []);
      setNotifUnreadCount(res.unreadCount || 0);
      if (popUnreadOnInitial) {
        const urgentUnread = (res.inbox || [])
          .filter((n) => !n.isRead && (n.priority === '高' || Boolean(n.dueAt) || n.kind === 'designer_feedback'))
          .slice(0, 2);
        if (urgentUnread.length > 0) {
          setPopupQueue(urgentUnread);
        }
      }
    } catch {
      // silent
    }
  };

  useEffect(() => {
    if (!currentUser?.id) return;
    void refreshNotifications(true);
    let es: EventSource | null = null;
    try {
      es = new EventSource(api.getNotificationStreamUrl(), { withCredentials: true });
      es.addEventListener('notification', (ev) => {
        try {
          const item = JSON.parse((ev as MessageEvent).data) as WorkspaceNotification;
          if (!item?.id) return;
          setNotifInbox((prev) => [item, ...prev.filter((x) => x.id !== item.id)]);
          setNotifUnreadCount((c) => c + 1);
          setPopupQueue((prev) => [item, ...prev.filter((x) => x.id !== item.id)].slice(0, 3));
        } catch {
          // ignore
        }
      });
    } catch {
      // fallback polling below
    }
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refreshNotifications(false);
    }, 15000);
    return () => {
      es?.close();
      window.clearInterval(timer);
    };
  }, [currentUser?.id]);

  const loadWorkspaceFromServer = async () => {
    const data = await api.bootstrap();
    setCurrentUser(data.user);
    setGroups(data.groups);
    setDesigners(data.employees);
    setTasks(data.tasks);
    setKnowledge(data.knowledge);
    setTotalKnowledgeCount(data.totalKnowledgeCount);
    setPendingCount(data.pendingCount ?? 0);
    setModels(data.models);
    if (data.routingRules) setRoutingRules(data.routingRules);
    setCallLogs(data.callLogs || []);
    setRuntimeMetrics(data.metrics);
    setActiveTaskId((prev) =>
      prev && data.tasks.some((t) => t.id === prev) ? prev : data.tasks[0]?.id || ''
    );
  };

  const refreshModelsAndLogs = async () => {
    try {
      const res = await api.getModels();
      setModels(res.models);
      setCallLogs(res.callLogs || []);
      if (res.metrics) setRuntimeMetrics(res.metrics);
    } catch {
      // ignore background refresh error
    }
  };

  useEffect(() => {
    const token = getAuthToken();
    if (!token) {
      setAuthChecked(true);
      return;
    }
    loadWorkspaceFromServer()
      .catch(() => {
        clearAuthToken();
        setCurrentUser(null);
      })
      .finally(() => setAuthChecked(true));
  }, []);

  const [showChangePwdModal, setShowChangePwdModal] = useState(false);
  const [oldPwd, setOldPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [pwdError, setPwdError] = useState('');

  const [reusedBanner, setReusedBanner] = useState<{
    title: string;
    prompt: string;
    modelId?: ModelId;
    image?: string;
    referenceImage?: string;
    museum?: string;
    category?: string;
    tags?: string[];
  } | null>(null);

  const [toast, setToast] = useState<string | null>(null);
  const [externalOpenToolRequest, setExternalOpenToolRequest] = useState<{
    kind: 'canva';
    nonce: number;
  } | null>(null);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  };

  const handleOpenInWorkbench = (taskId: string, stage?: DesignStage) => {
    const target = tasks.find((t) => t.id === taskId);
    if (target && target.status === 'pending') {
      const started: DesignTask = { ...target, status: 'in_progress' };
      setTasks((prev) => prev.map((t) => (t.id === taskId ? started : t)));
      api.updateTask(started).catch((err) => notify(err.message));
      notify(`已接单启动「${target.title}」，任务已流转为「进行中」`);
    }
    setReusedBanner(null);
    setExternalOpenToolRequest(null);
    setActiveTaskId(taskId);
    setActiveStage(stage ?? (target?.stage || 'lineart'));
    setWorkbenchViewMode('editor');
    setActiveTab('workbench');
  };

  const handleCreateTask = (newTask: DesignTask) => {
    setTasks((prev) => [newTask, ...prev]);
    api.createTask(newTask).catch((err) => notify(`保存失败：${err.message}`));
    const ids = newTask.assigneeIds && newTask.assigneeIds.length > 0 ? newTask.assigneeIds : [newTask.assigneeId];
    const names = ids
      .map((id) => designers.find((d) => d.id === id)?.name)
      .filter(Boolean)
      .join('、');
    notify(
      ids.length > 1
        ? `已建档入库并分配给 ${names}（${ids.length} 人协作同一画布）：${newTask.title}`
        : `已建档入库并派发给 ${names || '设计师'}：${newTask.title}`
    );
  };

  const handleReassignTask = (taskId: string, newAssigneeIds: string[]) => {
    const cleanIds = Array.from(new Set(newAssigneeIds.filter(Boolean)));
    if (cleanIds.length === 0) return;
    const primaryId = cleanIds[0];
    const names = cleanIds
      .map((id) => designers.find((d) => d.id === id)?.name)
      .filter(Boolean)
      .join('、');
    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, assigneeId: primaryId, assigneeIds: cleanIds } : t))
    );
    api
      .reassignTask(taskId, cleanIds)
      .then((res) => {
        if (res?.task) {
          setTasks((prev) => prev.map((t) => (t.id === res.task.id ? res.task : t)));
        }
      })
      .catch((err) => notify(`调整协作名单失败：${err.message}`));
    notify(
      cleanIds.length > 1
        ? `已设为 ${names}（${cleanIds.length} 人共同进入同一画布协作）`
        : `任务已指派给 ${names || '设计师'}`
    );
  };

  const handleUpdateTaskStatus = (taskId: string, status: TaskStatus) => {
    const target = tasks.find((t) => t.id === taskId);
    if (!target) return;
    const updated: DesignTask = { ...target, status };
    setTasks((prev) => prev.map((t) => (t.id === taskId ? updated : t)));
    api
      .updateTask(updated)
      .then((res) => {
        if (res?.task) {
          setTasks((prev) => prev.map((t) => (t.id === res.task.id ? res.task : t)));
        }
      })
      .catch((err) => notify(`状态更新失败：${err.message}`));
    notify(status === 'completed' ? '任务已标记完成' : '任务状态已更新');
  };

  const handleDeleteTask = (taskId: string) => {
    setTasks((prev) => {
      const next = prev.filter((t) => t.id !== taskId);
      if (activeTaskId === taskId && next.length > 0) {
        setActiveTaskId(next[0].id);
      }
      return next;
    });
    api.deleteTask(taskId).catch((err) => notify(`移入回收站失败：${err.message}`));
    notify('已将项目移入回收站，误删可随时在右上角「回收站」一键恢复');
  };

  const handleUpdateTask = (updated: DesignTask) => {
    setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    api
      .updateTask(updated)
      .then((res) => {
        if (res?.task) {
          setTasks((prev) => prev.map((t) => (t.id === res.task.id ? res.task : t)));
        }
      })
      .catch((err) => notify(`同步保存失败：${err.message}`));
  };

  const handleArchiveToKnowledge = (asset: KnowledgeAsset) => {
    setKnowledge((prev) => [asset, ...prev]);
    setTotalKnowledgeCount((c) => c + 1);
    api
      .createKnowledge(asset)
      .then((res) => {
        if (res?.asset) {
          setKnowledge((prev) => prev.map((k) => (k.id === res.asset.id ? res.asset : k)));
        }
        notify(res?.notice || `已持久化入库至设计知识库：${asset.title}`);
      })
      .catch((err) => notify(`入库失败：${err.message}`));
  };

  const handleReuseKnowledgeAsset = (asset: KnowledgeAsset) => {
    setKnowledge((prev) =>
      prev.map((k) => (k.id === asset.id ? { ...k, reuseCount: k.reuseCount + 1 } : k))
    );
    api.reuseKnowledge(asset.id).catch(() => {});
    setReusedBanner({
      title: asset.title,
      prompt: asset.prompt || `参考「${asset.title}」：${asset.designPhilosophy}`,
      modelId: asset.modelId,
      image: asset.image,
      referenceImage: asset.referenceImage,
      museum: asset.museum,
      category: asset.category,
      tags: asset.tags,
    });
    const targetId = visibleTasks.some((t) => t.id === activeTaskId)
      ? activeTaskId
      : visibleTasks[0]?.id;
    const targetTask = tasks.find((t) => t.id === targetId);
    if (targetTask) {
      const alreadyImported = (targetTask.concepts || []).some(
        (c) => c.image === asset.image && c.styleTag === '知识库引入'
      );
      const importedConcept = {
        id: `c-kb-${Date.now()}`,
        title: `知识库引入 · ${asset.title}`,
        styleTag: '知识库引入',
        image: asset.image,
        modelId: asset.modelId || 'liblib',
        prompt: asset.prompt || `参考「${asset.title}」：${asset.designPhilosophy}`,
        seed: Math.floor(10000000 + Math.random() * 89999999),
        aspectRatio: '1:1' as const,
        createdAt: '刚刚',
        isMaster: false,
        notes: `来自设计知识库（${asset.museum} · ${asset.category}）`,
      };
      const nextTask: DesignTask = {
        ...targetTask,
        customRefImage: { name: `知识库·${asset.title}`, url: asset.image },
        concepts: alreadyImported
          ? targetTask.concepts
          : [...targetTask.concepts, importedConcept],
      };
      setTasks((prev) => prev.map((t) => (t.id === targetTask.id ? nextTask : t)));
      api.updateTask(nextTask).catch((err) => notify(`项目同步失败：${err.message}`));
    }
    setActiveStage('concept');
    setWorkbenchViewMode('editor');
    setActiveTab('workbench');
    notify(`已将「${asset.title}」的成品图、参考图与提示词正式引入当前设计任务`);
  };

  const handleToggleModel = async (modelId: ModelId) => {
    try {
      const res = await api.toggleModel(modelId);
      setModels(res.models);
      const target = res.models.find((m) => m.id === modelId);
      notify(`${target?.shortName} 已${target?.enabled ? '启用' : '停用'}`);
    } catch (err) {
      notify(err instanceof Error ? err.message : '切换失败');
    }
  };

  const role: UserRole = currentUser?.role ?? 'lead';
  const currentDesignerId = currentUser?.id ?? 'd-00';
  const currentDesigner = currentUser ?? designers[0];

  // Role & Organizational Group-Level Isolation:
  // Lead & reviewer see all; Designer sees own/co-assigned projects + same-group shared projects (cross-group isolated!) + public-shared projects
  const isAssignedToCurrent = (t: DesignTask) =>
    t.assigneeId === currentDesignerId || (t.assigneeIds || []).includes(currentDesignerId);
  const getTaskGroup = (t: DesignTask) =>
    t.ownerGroup || designers.find((d) => d.id === t.assigneeId)?.group || '';
  const visibleTasks =
    role === 'lead' || role === 'reviewer'
      ? tasks
      : tasks.filter((t) => {
          if (isAssignedToCurrent(t)) return true;
          const scope = t.visibilityScope || (t.authScope === 'enterprise_shared' ? 'public_shared' : 'group_shared');
          if (scope === 'public_shared') return true;
          if (scope === 'group_shared') {
            const g = getTaskGroup(t);
            return Boolean(g && currentDesigner?.group && g === currentDesigner.group);
          }
          return false;
        });

  // Knowledge Base role-based isolation:
  // Lead sees all enterprise/department/restricted assets;
  // Designer sees enterprise + own department + restricted assets of museums they are assigned to + own personal drafts
  const myMuseums = new Set(
    tasks.filter(isAssignedToCurrent).map((t) => t.museum)
  );
  const visibleKnowledge =
    role === 'lead'
      ? knowledge
      : role === 'reviewer'
        ? knowledge.filter((k) => k.scope !== 'personal')
        : knowledge.filter((k) => {
            if (k.scope === 'enterprise') return true;
            if (k.scope === 'department') return k.department === currentDesigner.group;
            if (k.scope === 'restricted') return myMuseums.has(k.museum) || k.author === currentDesigner.name;
            return k.author === currentDesigner.name;
          });

  const safeActiveTaskId = visibleTasks.some((t) => t.id === activeTaskId)
    ? activeTaskId
    : (visibleTasks[0]?.id ?? tasks[0]?.id);

  const navItems: { id: NavTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    {
      id: 'tasks',
      label: '项目与任务',
      icon: <FolderKanban className="w-[18px] h-[18px]" />,
      badge: visibleTasks.filter((t) => t.status !== 'completed').length,
    },
    {
      id: 'workbench',
      label: 'AI 设计工作台',
      icon: <Wand2 className="w-[18px] h-[18px]" />,
    },
    {
      id: 'knowledge',
      label: '设计知识库',
      icon: <BookOpen className="w-[18px] h-[18px]" />,
      badge: visibleKnowledge.length,
    },
    ...(role === 'lead'
      ? [
          {
            id: 'team' as NavTab,
            label: '员工管理',
            icon: <Users className="w-[18px] h-[18px]" />,
            badge: designers.length,
          },
        ]
      : []),
    ...(role !== 'reviewer'
      ? [
          {
            id: 'models' as NavTab,
            label: '模型中心',
            icon: <Cpu className="w-[18px] h-[18px]" />,
          },
        ]
      : []),
  ];

  const handleLogin = async (employee: PilotDesigner) => {
    try {
      await loadWorkspaceFromServer();
      setActiveTab('tasks');
      setWorkbenchViewMode('hub');
      notify(`欢迎回来，${employee.name}（${employee.role === 'lead' ? '设计主管' : employee.role === 'reviewer' ? '公司审核人员' : employee.group}）`);
    } catch (err) {
      notify(err instanceof Error ? err.message : '加载工作空间失败');
    }
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      // ignore
    }
    clearAuthToken();
    setCurrentUser(null);
    setActiveTab('tasks');
    setWorkbenchViewMode('hub');
  };

  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F5F3EE] text-[#5C5954] gap-2.5 text-sm">
        <Loader2 className="w-4 h-4 animate-spin text-[#135B56]" />
        正在连接博韵云创服务…
      </div>
    );
  }

  if (!currentUser) {
    return <LoginView onLogin={handleLogin} />;
  }

  const isEditorFullscreen = activeTab === 'workbench' && workbenchViewMode === 'editor';

  return (
    <div className={`${isEditorFullscreen ? 'h-[100dvh] overflow-hidden' : 'min-h-screen'} flex text-[#1A1D1C]`}>
      {/* Warm Museum-Atelier Left Rail */}
      <aside className="w-[244px] shrink-0 bg-gradient-to-b from-[#FCFBF8] via-[#FAF8F4] to-[#F5F2EA] border-r border-[#1C1917]/[0.075] shadow-[1px_0_16px_-6px_rgba(28,25,23,0.05)] flex flex-col justify-between sticky top-0 h-[100dvh] select-none z-30 overflow-hidden">
        <div className="min-h-0 flex-1 overflow-y-auto">
          {/* Brand Header */}
          <div className="h-[72px] px-5 flex items-center gap-3 border-b border-[#1C1917]/[0.06]">
            <div className="relative w-9 h-9 rounded-xl bg-gradient-to-br from-[#166660] via-[#135B56] to-[#0C403C] text-[#FAF8F4] font-serif-cn font-bold text-[15px] flex items-center justify-center shadow-[0_4px_12px_rgba(19,91,86,0.28)] ring-1 ring-[#D4B475]/45">
              博
              <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#B08948] border-2 border-[#FAF8F4]" />
            </div>
            <div className="min-w-0">
              <div className="text-[16px] font-semibold tracking-[0.12em] text-[#1A1816] font-serif-cn leading-none">
                博韵云创
              </div>
              <div className="text-[10px] tracking-[0.1em] text-[#8C877E] mt-1.5 leading-none uppercase">
                文创 AI 设计平台
              </div>
            </div>
          </div>

          {/* Primary Navigation */}
          <nav className="px-3 py-4 space-y-1">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    if (item.id === 'workbench') {
                      setWorkbenchViewMode('hub');
                    }
                    setActiveTab(item.id);
                  }}
                  className={`relative w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-[13px] font-medium transition-all cursor-pointer ${
                    active
                      ? 'bg-white text-[#135B56] shadow-[0_1px_3px_rgba(26,29,28,0.05),0_4px_12px_rgba(26,29,28,0.04)] ring-1 ring-[#1A1D1C]/[0.06]'
                      : 'text-[#545956] hover:bg-[#1A1D1C]/[0.035] hover:text-[#1A1D1C]'
                  }`}
                >
                  {active && (
                    <span className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-4 rounded-r-full bg-[#135B56]" />
                  )}
                  <span className="flex items-center gap-2.5">
                    <span className={active ? 'text-[#135B56]' : 'text-[#868B87]'}>
                      {item.icon}
                    </span>
                    {item.label}
                    {item.id === 'knowledge' && role === 'lead' && pendingCount > 0 && (
                      <span aria-label={`待审核 ${pendingCount} 条`} title={`待审核 ${pendingCount} 条`}
                        className="rounded-full bg-red-600 px-1.5 text-[10px] leading-4 text-white">
                        {pendingCount}
                      </span>
                    )}
                  </span>
                  {item.badge !== undefined && (
                    <span
                      className={`text-[11px] px-1.5 py-0.5 rounded-md font-mono font-medium ${
                        active
                          ? 'bg-[#E9F3F1] text-[#135B56]'
                          : 'bg-[#1A1D1C]/[0.05] text-[#868B87]'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Recent Projects Quick Jump (Role-Isolated!) */}
          <div className="px-4 pt-3.5 border-t border-[#1C1917]/[0.05] mt-2">
            <div className="text-[11px] font-medium text-[#8C877E] px-2 mb-2.5 flex items-center justify-between">
              <span className="tracking-wide">{role === 'lead' ? '进行中项目' : role === 'reviewer' ? '待审阅项目' : '我的进行中项目'}</span>
              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#1C1917]/[0.05] text-[#6E6A63]">
                {visibleTasks.filter((t) => t.status === 'in_progress').length}
              </span>
            </div>
            <div className="space-y-1.5">
              {visibleTasks
                .filter((t) => t.status === 'in_progress')
                .slice(0, 4)
                .map((t) => {
                  const isSelected = activeTab === 'workbench' && safeActiveTaskId === t.id;
                  return (
                    <button
                      key={t.id}
                      onClick={() => handleOpenInWorkbench(t.id)}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left transition-all cursor-pointer group ${
                        isSelected
                          ? 'bg-white text-[#1A1816] shadow-[0_2px_8px_rgba(28,25,23,0.06)] ring-1 ring-[#135B56]/20'
                          : 'text-[#5C5954] hover:bg-white/80 hover:text-[#1A1816]'
                      }`}
                    >
                      <div className="relative shrink-0">
                        <img
                          src={t.concepts[0]?.image || t.artifactImage}
                          alt={t.title}
                          className="w-7 h-7 rounded-lg object-cover ring-1 ring-black/[0.08]"
                        />
                        <span className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full bg-[#135B56] ring-2 ring-[#FAF8F4]" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-medium truncate">{t.title.split('·')[0]}</div>
                        <div className="text-[10px] text-[#8C877E] truncate">{t.museum}</div>
                      </div>
                      <ChevronRight className="w-3.5 h-3.5 text-[#8C877E] opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                    </button>
                  );
                })}
            </div>
          </div>
        </div>

        {/* Bottom Studio Ecosystem & User Account */}
        <div className="p-3 border-t border-[#1A1D1C]/[0.06] space-y-2">
          <button
            type="button"
            onClick={() => {
              const targetId = safeActiveTaskId || visibleTasks[0]?.id;
              if (targetId) setActiveTaskId(targetId);
              setActiveTab('workbench');
              setWorkbenchViewMode('editor');
              setExternalOpenToolRequest({ kind: 'canva', nonce: Date.now() });
            }}
            title="打开内置开源精修与排版画布（调色、去白底、送审提案板、真分层 PSD 导出）"
            className="w-full px-3 py-2 rounded-xl bg-white/80 hover:bg-white border border-[#1A1D1C]/[0.06] hover:border-[#135B56]/30 flex items-center justify-between text-[11px] text-[#545956] hover:text-[#1A1D1C] cursor-pointer transition-all"
          >
            <span className="flex items-center gap-1.5 font-medium">
              <Layers className="w-3.5 h-3.5 text-[#135B56]" />
              精修与排版
            </span>
            <span className="flex items-center gap-1 font-semibold">
              <span className="px-1.5 py-0.5 rounded bg-[#E9F3F1] text-[#135B56] text-[10px]">画布</span>
              <span className="px-1.5 py-0.5 rounded bg-[#001E36] text-[#31A8FF] text-[10px]">PSD</span>
            </span>
          </button>

          {/* Real-Time Annotation & Reverse Feedback Inbox Button */}
          <button
            type="button"
            onClick={() => {
              setNotifDrawerOpen(true);
              void refreshNotifications(false);
            }}
            className="w-full px-3 py-2 rounded-xl bg-white/85 hover:bg-white border border-[#1A1D1C]/[0.06] hover:border-[#135B56]/30 flex items-center justify-between text-[11px] text-[#545956] hover:text-[#1A1D1C] cursor-pointer transition-all"
          >
            <span className="flex items-center gap-1.5 font-medium">
              <Bell className={`w-3.5 h-3.5 ${notifUnreadCount > 0 ? 'text-[#B91C1C]' : 'text-[#135B56]'}`} />
              批注提醒与反馈
            </span>
            {notifUnreadCount > 0 ? (
              <span className="px-1.5 py-0.5 rounded-full bg-[#B91C1C] text-white text-[10px] font-semibold leading-none">
                {notifUnreadCount > 99 ? '99+' : notifUnreadCount}
              </span>
            ) : (
              <span className="text-[10px] text-[#868B87]">无未读</span>
            )}
          </button>

          {/* Logged-in User Card + Change Password & Logout */}
          <div className="flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-xl bg-white border border-[#1A1D1C]/[0.06] shadow-[0_1px_3px_rgba(26,29,28,0.03)]">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-7 h-7 rounded-full bg-[#135B56] text-white text-xs font-medium flex items-center justify-center shrink-0">
                {currentUser.avatarInitials}
              </span>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#1A1D1C] truncate">{currentUser.name}</div>
                <div className="text-[10px] text-[#868B87] truncate">
                  {currentUser.role === 'lead' ? '设计主管' : currentUser.role === 'reviewer' ? '公司审核人员' : currentUser.group}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                title="修改个人密码"
                onClick={() => {
                  setOldPwd('');
                  setNewPwd('');
                  setConfirmPwd('');
                  setPwdError('');
                  setShowChangePwdModal(true);
                }}
                className="p-1.5 rounded-lg text-[#868B87] hover:text-[#135B56] hover:bg-[#F5F3EE] cursor-pointer transition-colors"
              >
                <KeyRound className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="退出登录"
                onClick={handleLogout}
                className="p-1.5 rounded-lg text-[#868B87] hover:text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Workspace */}
      <main
        className={`flex-1 min-w-0 ${
          activeTab === 'workbench' && workbenchViewMode === 'editor' ? 'h-[100dvh] overflow-hidden' : ''
        }`}
      >
        <ErrorBoundary key={activeTab} fallbackTitle="当前工作视图渲染异常，已自动隔离">
          <Suspense
            fallback={
              <div className="min-h-[420px] w-full flex items-center justify-center gap-2 text-xs text-[#6E6A63]">
                <Loader2 className="w-4 h-4 animate-spin text-[#135B56]" />
                正在按需载入模块...
              </div>
            }
          >
        {activeTab === 'tasks' && (
          <TaskDispatchView
            tasks={visibleTasks}
            designers={designers}
            groups={groups}
            currentRole={role}
            currentDesignerId={currentDesignerId}
            currentUserName={currentUser.name}
            initialDesignerFilter={initialTaskDesignerFilter}
            onClearInitialDesignerFilter={() => setInitialTaskDesignerFilter('all')}
            onOpenInWorkbench={handleOpenInWorkbench}
            onCreateTask={handleCreateTask}
            onReassignTask={handleReassignTask}
            onUpdateTaskStatus={handleUpdateTaskStatus}
            onUpdateTask={handleUpdateTask}
            onDeleteTask={handleDeleteTask}
            onRestoreTask={(restored) => {
              setTasks((prev) => [restored, ...prev.filter((t) => t.id !== restored.id)]);
              notify(`已从回收站恢复项目「${restored.title}」`);
            }}
            onClearSampleData={async () => {
              try {
                await api.clearSampleData();
                await loadWorkspaceFromServer();
                notify('已清空初始预置参考项目与素材，当前仅保留真实在档数据');
              } catch (err) {
                notify(err instanceof Error ? err.message : '清空失败');
              }
            }}
            onArchiveToKnowledge={handleArchiveToKnowledge}
            onNotify={notify}
          />
        )}

        {activeTab === 'workbench' && (
          <WorkbenchView
            tasks={visibleTasks}
            viewMode={workbenchViewMode}
            activeTaskId={safeActiveTaskId || ''}
            activeStage={activeStage}
            models={models}
            routingRules={routingRules}
            designers={designers}
            currentUserId={currentUser.id}
            currentUserName={currentUser.name}
            currentUserRole={role}
            existingKnowledge={visibleKnowledge}
            externalOpenToolRequest={externalOpenToolRequest}
            onClearExternalToolRequest={() => setExternalOpenToolRequest(null)}
            reusedPromptBanner={reusedBanner}
            onClearReusedBanner={() => setReusedBanner(null)}
            onEnterProject={(taskId, stage) => {
              const t = tasks.find((x) => x.id === taskId);
              if (t && t.status === 'pending') {
                const started: DesignTask = { ...t, status: 'in_progress' };
                setTasks((prev) =>
                  prev.map((item) => (item.id === taskId ? started : item))
                );
                api.updateTask(started).catch((err) => notify(`项目状态同步失败：${err.message}`));
                notify(`已启动项目「${t.title}」，状态已流转为「进行中」`);
              }
              setReusedBanner(null);
              setExternalOpenToolRequest(null);
              setActiveTaskId(taskId);
              setActiveStage(stage ?? (t?.stage || 'lineart'));
              setWorkbenchViewMode('editor');
            }}
            onBackToHub={() => setWorkbenchViewMode('hub')}
            onChangeStage={(nextStage) => {
              setActiveStage(nextStage);
              const stageOrder: Record<DesignStage, number> = {
                lineart: 1,
                concept: 2,
                deepen: 3,
                archive: 4,
              };
              const current = tasks.find((item) => item.id === safeActiveTaskId);
              if (current) {
                const updatedStage =
                  stageOrder[nextStage] > stageOrder[current.stage] ? nextStage : current.stage;
                const updatedStatus =
                  current.status === 'pending' ? 'in_progress' : current.status;
                if (updatedStage !== current.stage || updatedStatus !== current.status) {
                  const nextTask: DesignTask = {
                    ...current,
                    stage: updatedStage,
                    status: updatedStatus,
                  };
                  setTasks((prev) =>
                    prev.map((item) => (item.id === safeActiveTaskId ? nextTask : item))
                  );
                  api.updateTask(nextTask).catch((err) => notify(`阶段进度同步失败：${err.message}`));
                }
              }
            }}
            onUpdateTask={handleUpdateTask}
            onArchiveToKnowledge={handleArchiveToKnowledge}
            onJumpToKnowledge={() => setActiveTab('knowledge')}
            onJumpToModels={() => setActiveTab('models')}
            onAiCallCompleted={refreshModelsAndLogs}
            onNotify={notify}
          />
        )}

        {activeTab === 'knowledge' && (
          <KnowledgeBaseView
            assets={visibleKnowledge}
            pendingCount={pendingCount}
            onPendingCount={setPendingCount}
            totalAssetCount={totalKnowledgeCount || knowledge.length}
            currentRole={role}
            currentDesignerName={currentDesigner.name}
            currentDesignerGroup={currentDesigner.group}
            models={models}
            onReuseAsset={handleReuseKnowledgeAsset}
            onAddExternalAsset={(a) => {
              setKnowledge((prev) => [a, ...prev]);
              setTotalKnowledgeCount((c) => c + 1);
              api
                .createKnowledge(a)
                .then((res) => {
                  if (res?.asset) {
                    setKnowledge((prev) => prev.map((k) => (k.id === res.asset.id ? res.asset : k)));
                  }
                  notify(res?.notice || `已持久化入库至设计知识库：${a.title}`);
                })
                .catch((err) => notify(`上传入库失败：${err.message}`));
            }}
            onUpdateAsset={(updated) => {
              setKnowledge((prev) => prev.map((k) => (k.id === updated.id ? updated : k)));
              api
                .updateKnowledge(updated)
                .then((res) => {
                  if (res?.asset) {
                    setKnowledge((prev) => prev.map((k) => (k.id === res.asset.id ? res.asset : k)));
                  }
                  if (res?.notice) notify(res.notice);
                })
                .catch((err) => notify(`更新失败：${err.message}`));
            }}
            onApproveAsset={async (assetId) => {
              try {
                const res = await api.approveKnowledge(assetId);
                setPendingCount(res.pendingCount ?? 0);
                if (res?.asset) {
                  setKnowledge((prev) => prev.some((k) => k.id === assetId)
                    ? prev.map((k) => (k.id === assetId ? res.asset : k))
                    : [res.asset, ...prev]);
                }
                notify('已确认发布至全员共享知识库');
                return true;
              } catch (err) {
                notify(err instanceof Error ? `批准失败：${err.message}` : '批准失败');
                return false;
              }
            }}
            onDeleteAsset={(assetId) => {
              setKnowledge((prev) => prev.filter((k) => k.id !== assetId));
              setTotalKnowledgeCount((c) => Math.max(0, c - 1));
              api.deleteKnowledge(assetId).catch((err) => notify(`删除失败：${err.message}`));
              notify('已从设计知识库移除该条目');
            }}
            onNotify={notify}
          />
        )}

        {activeTab === 'team' && (
          <TeamView
            designers={designers}
            groups={groups}
            currentUserId={currentUser.id}
            tasks={tasks}
            knowledge={knowledge}
            onAddDesigner={async (d) => {
              try {
                const res = await api.createEmployee(d);
                setDesigners((prev) => [...prev, res.employee]);
                if (!groups.includes(res.employee.group)) {
                  setGroups((prev) => [...prev, res.employee.group]);
                }
                notify(`已创建员工账号并写入数据库：${res.employee.name}（${res.employee.email}）`);
              } catch (err) {
                notify(err instanceof Error ? err.message : '创建员工失败');
              }
            }}
            onUpdateDesigner={async (updated) => {
              try {
                const res = await api.updateEmployee(updated);
                setDesigners((prev) => prev.map((d) => (d.id === updated.id ? res.employee : d)));
                if (res.employee.id === currentUser.id) setCurrentUser(res.employee);
                notify(`已更新 ${res.employee.name} 的账号与信息`);
              } catch (err) {
                notify(err instanceof Error ? err.message : '更新失败');
              }
            }}
            onDeleteDesigner={async (id) => {
              const target = designers.find((d) => d.id === id);
              try {
                await api.deleteEmployee(id);
                setDesigners((prev) => prev.filter((d) => d.id !== id));
                notify(`已删除员工账号：${target?.name ?? ''}`);
              } catch (err) {
                notify(err instanceof Error ? err.message : '删除失败');
              }
            }}
            onToggleStatus={async (id) => {
              const target = designers.find((d) => d.id === id);
              if (!target) return;
              try {
                const res = await api.toggleEmployeeStatus(id);
                setDesigners((prev) => prev.map((d) => (d.id === id ? res.employee : d)));
                notify(
                  res.employee.status === 'disabled'
                    ? `已停用 ${target.name}（${target.email}），其登录会话已强制失效`
                    : `已重新启用 ${target.name}（${target.email}）`
                );
              } catch (err) {
                notify(err instanceof Error ? err.message : '状态切换失败');
              }
            }}
            onResetPassword={async (id, newPassword) => {
              const target = designers.find((d) => d.id === id);
              try {
                await api.resetEmployeePassword(id, newPassword);
                notify(`已加密重置 ${target?.name ?? ''} 的登录密码`);
              } catch (err) {
                notify(err instanceof Error ? err.message : '密码重置失败');
              }
            }}
            onAddGroup={async (groupName) => {
              try {
                const res = await api.addGroup(groupName);
                setGroups(res.groups);
                notify(`已新建专业小组：${groupName}`);
              } catch (err) {
                notify(err instanceof Error ? err.message : '新建小组失败');
              }
            }}
            onRenameGroup={async (oldName, newName) => {
              try {
                const res = await api.renameGroup(oldName, newName);
                setGroups(res.groups);
                setDesigners((prev) =>
                  prev.map((d) => (d.group === oldName ? { ...d, group: newName } : d))
                );
                setKnowledge((prev) =>
                  prev.map((k) => (k.department === oldName ? { ...k, department: newName } : k))
                );
                notify(`已将「${oldName}」重命名为「${newName}」`);
              } catch (err) {
                notify(err instanceof Error ? err.message : '重命名失败');
              }
            }}
            onDeleteGroup={async (groupName) => {
              try {
                const res = await api.deleteGroup(groupName);
                setGroups(res.groups);
                notify(`已删除空小组：${groupName}`);
              } catch (err) {
                notify(err instanceof Error ? err.message : '删除小组失败');
              }
            }}
            onViewDesignerTasks={(designerId) => {
              setInitialTaskDesignerFilter(designerId);
              setActiveTab('tasks');
            }}
          />
        )}

        {activeTab === 'models' && (
          <PilotMetricsView
            models={models}
            routingRules={routingRules}
            callLogs={callLogs}
            metrics={runtimeMetrics}
            currentRole={role}
            currentDesignerName={currentUser.name}
            onToggleModel={handleToggleModel}
            onAddModel={async (payload) => {
              try {
                const res = await api.createModel(payload);
                setModels(res.models);
                notify(`已接入新模型引擎「${res.created.name}」，工作台与环节路由已同步可用`);
              } catch (err) {
                notify(err instanceof Error ? err.message : '新增模型失败');
              }
            }}
            onDeleteModel={async (modelId) => {
              try {
                const res = await api.deleteModel(modelId);
                setModels(res.models);
                notify('已移除该自定义模型引擎');
              } catch (err) {
                notify(err instanceof Error ? err.message : '删除模型失败');
              }
            }}
            onUpdateRouting={async (rules) => {
              setRoutingRules(rules);
              try {
                await api.saveStageRouting(rules);
                notify('已保存环节自动路由策略并同步全团队');
              } catch (err) {
                notify(err instanceof Error ? err.message : '保存路由策略失败');
              }
            }}
            onUpdateModelConfig={async (modelId, apiConfig, customToast, meta) => {
              try {
                const res = await api.saveModelConfig(modelId, {
                  name: meta?.name,
                  shortName: meta?.shortName,
                  tagline: meta?.tagline,
                  protocol: meta?.protocol,
                  endpoint: apiConfig.endpoint,
                  companyApiKey: apiConfig.apiKey,
                  companySecretKey: apiConfig.secretKey,
                  personalApiKey: apiConfig.personalApiKey,
                  personalSecretKey: apiConfig.personalSecretKey,
                  personalWorkflowId: apiConfig.personalWorkflowId,
                  personalEndpoint: apiConfig.personalEndpoint,
                  personalModelVersion: apiConfig.personalModelVersion,
                  keyPriority: apiConfig.keyPriority,
                  modelVersion: apiConfig.modelVersion,
                  workflowLineartId: apiConfig.workflowLineartId,
                  workflowDeepenId: apiConfig.workflowDeepenId,
                  monthlyQuotaPerUser: apiConfig.monthlyQuotaPerUser,
                  timeoutSec: apiConfig.timeoutSec,
                  disableTraining: apiConfig.disableTraining,
                  lastTestedAt: apiConfig.lastTestedAt,
                  lastLatencyMs: apiConfig.lastLatencyMs,
                });
                setModels(res.models);
                const name = res.models.find((m) => m.id === modelId)?.name ?? '';
                notify(
                  customToast ||
                    `已加密保存 ${name} 密钥与接口配置`
                );
              } catch (err) {
                notify(err instanceof Error ? err.message : '保存配置失败');
              }
            }}
          />
        )}
          </Suspense>
        </ErrorBoundary>
      </main>

      {/* Self-Service Change Password Modal */}
      {showChangePwdModal && (
        <div
          className="fixed inset-0 z-50 bg-black/35 backdrop-blur-[3px] flex items-center justify-center p-4"
          onClick={() => setShowChangePwdModal(false)}
        >
          <div
            className="bg-white rounded-2xl border border-black/[0.08] w-full max-w-sm overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-black/[0.06] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#111318]">修改个人密码</h3>
              <button
                type="button"
                onClick={() => setShowChangePwdModal(false)}
                className="p-1 rounded-lg hover:bg-[#F5F6F8] text-[#868C98] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (newPwd.trim().length < 6) {
                  setPwdError('新密码至少需要 6 位');
                  return;
                }
                if (newPwd !== confirmPwd) {
                  setPwdError('两次输入的新密码不一致');
                  return;
                }
                try {
                  await api.changePassword(oldPwd, newPwd.trim());
                  setShowChangePwdModal(false);
                  notify('登录密码已加密更新，下次登录请使用新密码');
                } catch (err) {
                  setPwdError(err instanceof Error ? err.message : '修改密码失败');
                }
              }}
              className="p-6 space-y-4"
            >
              <div className="rounded-xl bg-[#F7F8FA] border border-black/[0.05] px-3.5 py-2 text-xs">
                <div className="font-medium text-[#111318]">{currentUser.name}</div>
                <div className="text-[11px] text-[#666D7A] font-mono mt-0.5">{currentUser.email}</div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#525866] mb-1">原密码</label>
                <input
                  type="password"
                  required
                  value={oldPwd}
                  onChange={(e) => {
                    setOldPwd(e.target.value);
                    if (pwdError) setPwdError('');
                  }}
                  placeholder="请输入当前密码"
                  className="w-full px-3 py-2 rounded-xl border border-black/[0.1] text-xs focus:outline-none focus:border-[#0F5F5B]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#525866] mb-1">新密码</label>
                <input
                  type="password"
                  required
                  value={newPwd}
                  onChange={(e) => {
                    setNewPwd(e.target.value);
                    if (pwdError) setPwdError('');
                  }}
                  placeholder="请输入新密码（至少 4 位）"
                  className="w-full px-3 py-2 rounded-xl border border-black/[0.1] text-xs focus:outline-none focus:border-[#0F5F5B]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#525866] mb-1">确认新密码</label>
                <input
                  type="password"
                  required
                  value={confirmPwd}
                  onChange={(e) => {
                    setConfirmPwd(e.target.value);
                    if (pwdError) setPwdError('');
                  }}
                  placeholder="请再次输入新密码"
                  className="w-full px-3 py-2 rounded-xl border border-black/[0.1] text-xs focus:outline-none focus:border-[#0F5F5B]"
                />
              </div>
              {pwdError && <div className="text-xs text-[#B91C1C]">{pwdError}</div>}
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowChangePwdModal(false)}
                  className="px-3.5 py-2 rounded-xl border border-black/[0.1] text-xs text-[#525866] hover:bg-[#F5F6F8] cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#0F5F5B] hover:bg-[#0B4A47] text-white text-xs font-medium cursor-pointer"
                >
                  保存新密码
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Global Pop-Up Annotation Reminders & Designer-to-Lead Reverse Feedback Drawer */}
      <NotificationCenter
        inbox={notifInbox}
        sent={notifSent}
        popupQueue={popupQueue}
        drawerOpen={notifDrawerOpen}
        currentRole={role}
        onCloseDrawer={() => setNotifDrawerOpen(false)}
        onDismissPopup={(id) => setPopupQueue((prev) => prev.filter((x) => x.id !== id))}
        onMarkRead={(id) => {
          setNotifInbox((prev) => prev.map((x) => (x.id === id ? { ...x, isRead: true } : x)));
          setNotifUnreadCount((c) => Math.max(0, c - 1));
          void api.markNotificationRead(id).catch(() => {});
        }}
        onMarkAllRead={() => {
          setNotifInbox((prev) => prev.map((x) => ({ ...x, isRead: true })));
          setNotifUnreadCount(0);
          setPopupQueue([]);
          void api.markAllNotificationsRead().catch(() => {});
        }}
        onReply={async (id, replyText, resolve) => {
          const res = await api.replyNotification(id, { replyText, resolve });
          if (res?.notification) {
            setNotifInbox((prev) => prev.map((x) => (x.id === id ? res.notification : x)));
          }
          void refreshNotifications(false);
          notify('已发送反馈回复并同步弹出通知对方');
        }}
        onJumpToTask={(taskId) => {
          handleOpenInWorkbench(taskId);
        }}
      />

      {/* Subtle Floating Toast */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#111318]/92 backdrop-blur-md text-white px-4 py-2.5 rounded-xl shadow-lg flex items-center gap-2 text-xs">
          <CheckCircle2 className="w-4 h-4 text-[#4FD1C5] shrink-0" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}

export default App;
