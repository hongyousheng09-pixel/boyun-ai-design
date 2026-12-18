import React, { useState } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  ArrowUpRight,
  X,
  Search,
  KeyRound,
  Ban,
  CheckCircle2,
  Shield,
  User,
  Copy,
  Check,
  RefreshCw,
  Eye,
  EyeOff,
  FolderCog,
} from 'lucide-react';
import type { DesignTask, EmployeeStatus, KnowledgeAsset, PilotDesigner, UserRole } from '../types';
import { StudioSelect } from './StudioSelect';

interface TeamViewProps {
  designers: PilotDesigner[];
  groups: string[];
  currentUserId: string;
  tasks: DesignTask[];
  knowledge: KnowledgeAsset[];
  onAddDesigner: (d: PilotDesigner) => void;
  onUpdateDesigner: (d: PilotDesigner) => void;
  onDeleteDesigner: (id: string) => void;
  onToggleStatus: (id: string) => void;
  onResetPassword: (id: string, newPassword: string) => void;
  onAddGroup: (groupName: string) => void;
  onRenameGroup: (oldName: string, newName: string) => void;
  onDeleteGroup: (groupName: string) => void;
  onViewDesignerTasks: (designerId: string) => void;
}

const generateRandomPassword = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  let pwd = 'By';
  for (let i = 0; i < 6; i++) {
    pwd += chars[Math.floor(Math.random() * chars.length)];
  }
  return pwd;
};

export const TeamView: React.FC<TeamViewProps> = ({
  designers,
  groups,
  currentUserId,
  tasks,
  onAddDesigner,
  onUpdateDesigner,
  onDeleteDesigner,
  onToggleStatus,
  onResetPassword,
  onAddGroup,
  onRenameGroup,
  onDeleteGroup,
  onViewDesignerTasks,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [groupFilter, setGroupFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | EmployeeStatus>('all');

  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Add / Edit form state
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [initialPassword, setInitialPassword] = useState('123456');
  const [showInitPwd, setShowInitPwd] = useState(false);
  const [role, setRole] = useState<UserRole>('designer');
  const [phone, setPhone] = useState('');
  const [group, setGroup] = useState(groups[1] || groups[0] || '文创综合组');
  const [specialty, setSpecialty] = useState('');
  const [softwareText, setSoftwareText] = useState('Photoshop, Illustrator');
  const [formError, setFormError] = useState('');

  // Inline quick-create group inside Add/Edit modal
  const [addingInlineGroup, setAddingInlineGroup] = useState(false);
  const [inlineGroupName, setInlineGroupName] = useState('');
  const [inlineGroupError, setInlineGroupError] = useState('');

  // Group Management Modal state
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [newGroupInput, setNewGroupInput] = useState('');
  const [groupModalError, setGroupModalError] = useState('');
  const [renamingGroup, setRenamingGroup] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  // Reset Password Modal state
  const [resetTarget, setResetTarget] = useState<PilotDesigner | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [copiedPwd, setCopiedPwd] = useState(false);

  const allGroups = Array.from(new Set([...groups, ...designers.map((d) => d.group)]));

  const filtered = designers.filter((d) => {
    if (groupFilter !== 'all' && d.group !== groupFilter) return false;
    if (statusFilter !== 'all' && d.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      return (
        d.name.toLowerCase().includes(q) ||
        d.email.toLowerCase().includes(q) ||
        (d.phone || '').toLowerCase().includes(q) ||
        d.group.toLowerCase().includes(q) ||
        d.specialty.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const activeCount = designers.filter((d) => d.status === 'active').length;
  const disabledCount = designers.length - activeCount;
  const leadCount = designers.filter((d) => d.role === 'lead').length;
  const designerOnlyList = designers.filter((d) => d.role === 'designer');
  const avgLineart =
    designerOnlyList.length > 0
      ? (designerOnlyList.reduce((acc, d) => acc + d.avgLineartHours, 0) / designerOnlyList.length).toFixed(1)
      : '0.0';
  const avgDeepen =
    designerOnlyList.length > 0
      ? (designerOnlyList.reduce((acc, d) => acc + d.avgDeepenHours, 0) / designerOnlyList.length).toFixed(1)
      : '0.0';

  const openAdd = () => {
    setEditingId(null);
    setName('');
    setEmail('');
    setInitialPassword('123456');
    setShowInitPwd(false);
    setRole('designer');
    setPhone('');
    setGroup(allGroups.find((g) => g !== '设计部管理') || allGroups[0] || '文创综合组');
    setSpecialty('');
    setSoftwareText('Photoshop, Illustrator');
    setFormError('');
    setAddingInlineGroup(false);
    setInlineGroupName('');
    setInlineGroupError('');
    setShowModal(true);
  };

  const openEdit = (d: PilotDesigner) => {
    setEditingId(d.id);
    setName(d.name);
    setEmail(d.email);
    setRole(d.role);
    setPhone(d.phone || '');
    setGroup(d.group);
    setSpecialty(d.specialty);
    setSoftwareText(d.software.join(', '));
    setFormError('');
    setAddingInlineGroup(false);
    setInlineGroupName('');
    setInlineGroupError('');
    setShowModal(true);
  };

  const handleConfirmInlineGroup = () => {
    const clean = inlineGroupName.trim();
    if (!clean) {
      setInlineGroupError('请输入新小组名称');
      return;
    }
    if (allGroups.includes(clean)) {
      setGroup(clean);
      setAddingInlineGroup(false);
      setInlineGroupName('');
      setInlineGroupError('');
      return;
    }
    onAddGroup(clean);
    setGroup(clean);
    setAddingInlineGroup(false);
    setInlineGroupName('');
    setInlineGroupError('');
  };

  const openResetPwd = (d: PilotDesigner) => {
    setResetTarget(d);
    setNewPassword(generateRandomPassword());
    setCopiedPwd(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanName) {
      setFormError('请输入员工姓名');
      return;
    }
    if (!cleanEmail) {
      setFormError('请输入登录邮箱或账号');
      return;
    }
    const duplicate = designers.find(
      (d) => d.email.toLowerCase() === cleanEmail && d.id !== editingId
    );
    if (duplicate) {
      setFormError(`账号「${cleanEmail}」已被 ${duplicate.name} 占用，请更换`);
      return;
    }
    if (!editingId && initialPassword.trim().length < 4) {
      setFormError('初始密码至少 4 位');
      return;
    }

    const sw = softwareText
      .split(/[,，、]/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (editingId) {
      const target = designers.find((d) => d.id === editingId);
      if (target) {
        onUpdateDesigner({
          ...target,
          name: cleanName,
          email: cleanEmail,
          role: target.id === currentUserId ? target.role : role,
          phone: phone.trim() || undefined,
          avatarInitials: cleanName.slice(0, 1),
          group,
          specialty: specialty.trim() || target.specialty,
          software: sw.length > 0 ? sw : target.software,
        });
      }
    } else {
      onAddDesigner({
        id: `d-${Date.now()}`,
        name: cleanName,
        email: cleanEmail,
        password: initialPassword.trim(),
        role,
        status: 'active',
        phone: phone.trim() || undefined,
        lastLoginAt: '未登录',
        avatarInitials: cleanName.slice(0, 1),
        group,
        specialty: specialty.trim() || '文创综合设计',
        software: sw.length > 0 ? sw : ['Photoshop', 'Illustrator'],
        activeTasks: 0,
        completedTasks: 0,
        avgLineartHours: 0.9,
        avgDeepenHours: 2.6,
        knowledgeContributions: 0,
      });
    }
    setShowModal(false);
  };

  const handleConfirmResetPwd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget || newPassword.trim().length < 4) return;
    onResetPassword(resetTarget.id, newPassword.trim());
    setResetTarget(null);
  };

  const handleCopyPwd = () => {
    navigator.clipboard?.writeText(newPassword);
    setCopiedPwd(true);
    setTimeout(() => setCopiedPwd(false), 1800);
  };

  return (
    <div className="w-full px-6 md:px-8 xl:px-10 2xl:px-12 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#1C1917]/[0.065]">
        <div>
          <div className="inline-flex items-center gap-2 text-[11px] font-semibold tracking-[0.2em] uppercase text-[#B08948] mb-1.5">
            <span className="w-5 h-[1.5px] bg-[#B08948]/70 rounded-full" />
            TEAM & ACCOUNTS
          </div>
          <h1 className="text-[30px] font-serif-cn font-semibold tracking-tight text-[#1A1816] leading-tight">
            员工管理
          </h1>
          <p className="text-[13px] text-[#7A756D] mt-1.5">
            管理平台登录账号、角色权限、专业小组分配及团队设计效能统计（设计部共 34 人）
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={() => {
              setNewGroupInput('');
              setGroupModalError('');
              setRenamingGroup(null);
              setShowGroupModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white border border-[#1C1917]/[0.09] hover:border-[#135B56]/45 hover:text-[#135B56] text-[#1A1816] text-xs font-medium cursor-pointer transition-colors shadow-[0_1px_2px_rgba(28,25,23,0.03)]"
          >
            <FolderCog className="w-4 h-4 text-[#135B56]" />
            小组管理 ({allGroups.length})
          </button>
          <button
            onClick={openAdd}
            className="studio-btn-primary inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-medium cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            新增员工账号
          </button>
        </div>
      </div>

      {/* Overview KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="studio-card rounded-2xl p-5 space-y-2.5 relative overflow-hidden">
          <span className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#135B56]/70 via-[#135B56]/20 to-transparent" />
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#6E6A63]">已开通账号</span>
            <span className="text-[11px] font-medium text-[#135B56] bg-[#E9F3F1] px-2.5 py-0.5 rounded-full">
              正常 {activeCount}
            </span>
          </div>
          <div className="flex items-baseline gap-2.5">
            <span className="text-[32px] font-serif-cn font-semibold tracking-tight text-[#1A1816] leading-none">
              {designers.length}
            </span>
            <span className="text-xs text-[#8C877E]">
              {disabledCount > 0 ? `已停用 ${disabledCount} 人` : '全部状态正常'}
            </span>
          </div>
        </div>

        <div className="studio-card rounded-2xl p-5 space-y-2.5 relative overflow-hidden">
          <span className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#B08948]/75 via-[#B08948]/20 to-transparent" />
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#6E6A63]">角色权限分布</span>
            <span className="text-[11px] font-medium text-[#8C6D37] bg-[#FBF5E8] px-2.5 py-0.5 rounded-full">
              分级隔离
            </span>
          </div>
          <div className="flex items-baseline gap-3">
            <span className="text-[28px] font-serif-cn font-semibold tracking-tight text-[#1A1816] leading-none">
              {leadCount} <span className="text-xs font-sans font-normal text-[#8C877E]">主管</span>
            </span>
            <span className="text-[#D4CFC5]">·</span>
            <span className="text-[28px] font-serif-cn font-semibold tracking-tight text-[#1A1816] leading-none">
              {designerOnlyList.length} <span className="text-xs font-sans font-normal text-[#8C877E]">设计师</span>
            </span>
          </div>
        </div>

        <div className="studio-card rounded-2xl p-5 space-y-2.5 relative overflow-hidden">
          <span className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#135B56]/70 via-[#135B56]/20 to-transparent" />
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#6E6A63]">团队线稿均耗时</span>
            <span className="text-[11px] font-semibold text-[#135B56] bg-[#E9F3F1] px-2.5 py-0.5 rounded-full">
              -81%
            </span>
          </div>
          <div className="flex items-baseline gap-2.5">
            <span className="text-[32px] font-serif-cn font-semibold tracking-tight text-[#1A1816] leading-none">
              {avgLineart}h
            </span>
            <span className="text-xs text-[#8C877E]">原手绘 4.2h</span>
          </div>
        </div>

        <div className="studio-card rounded-2xl p-5 space-y-2.5 relative overflow-hidden">
          <span className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#135B56]/70 via-[#135B56]/20 to-transparent" />
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#6E6A63]">团队深化均耗时</span>
            <span className="text-[11px] font-semibold text-[#135B56] bg-[#E9F3F1] px-2.5 py-0.5 rounded-full">
              -70%
            </span>
          </div>
          <div className="flex items-baseline gap-2.5">
            <span className="text-[32px] font-serif-cn font-semibold tracking-tight text-[#1A1816] leading-none">
              {avgDeepen}h
            </span>
            <span className="text-xs text-[#8C877E]">原流程 8.4h</span>
          </div>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="studio-toolbar rounded-2xl p-2.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 bg-[#EFECE5]/90 p-1 rounded-xl">
          <button
            onClick={() => setGroupFilter('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-all ${
              groupFilter === 'all'
                ? 'bg-white text-[#1A1816] shadow-[0_1px_3px_rgba(28,25,23,0.08)]'
                : 'text-[#6E6A63] hover:text-[#1A1816]'
            }`}
          >
            全部 ({designers.length})
          </button>
          {allGroups.map((g) => {
            const count = designers.filter((d) => d.group === g).length;
            return (
              <button
                key={g}
                onClick={() => setGroupFilter(g)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-all ${
                  groupFilter === g
                    ? 'bg-white text-[#1A1816] shadow-[0_1px_3px_rgba(28,25,23,0.08)]'
                    : 'text-[#6E6A63] hover:text-[#1A1816]'
                }`}
              >
                {g} ({count})
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2.5">
          <StudioSelect
            value={statusFilter}
            onChange={(val) => setStatusFilter(val as 'all' | EmployeeStatus)}
            className="min-w-[116px]"
            options={[
              { value: 'all', label: '全部状态' },
              { value: 'active', label: '仅看正常' },
              { value: 'disabled', label: '仅看已停用' },
            ]}
          />

          <div className="relative flex-1 sm:w-64">
            <Search className="w-3.5 h-3.5 text-[#8C877E] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜索姓名、账号、手机号…"
              className="w-full pl-8 pr-3 py-2 rounded-xl bg-white border border-[#1C1917]/[0.08] text-xs text-[#1A1816] placeholder:text-[#9C978E] focus:outline-none focus:border-[#135B56]"
            />
          </div>
        </div>
      </div>

      {/* Employees & Accounts Table */}
      <div className="studio-card rounded-[22px] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#FAF8F4] text-[#8C877E] border-b border-[#1C1917]/[0.06] text-[11px] tracking-wide">
              <tr>
                <th className="px-6 py-4 font-medium">员工与登录账号</th>
                <th className="px-4 py-4 font-medium">角色权限</th>
                <th className="px-4 py-4 font-medium">专业小组与方向</th>
                <th className="px-4 py-4 font-medium">账号状态 / 最近登录</th>
                <th className="px-4 py-4 font-medium text-center">进行中 / 已完成</th>
                <th className="px-4 py-4 font-medium text-right">线稿 / 深化</th>
                <th className="px-6 py-4 font-medium text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1C1917]/[0.045]">
              {filtered.map((d) => {
                const isSelf = d.id === currentUserId;
                const liveInProgress = tasks.filter(
                  (t) => t.assigneeId === d.id && t.status === 'in_progress'
                ).length;
                const livePending = tasks.filter(
                  (t) => t.assigneeId === d.id && t.status === 'pending'
                ).length;
                const liveDone =
                  d.completedTasks +
                  tasks.filter((t) => t.assigneeId === d.id && t.status === 'completed').length;
                const disabled = d.status === 'disabled';

                return (
                  <tr
                    key={d.id}
                    className={`transition-colors ${
                      disabled ? 'bg-[#FAF8F4]/70 opacity-70' : 'hover:bg-[#FAF8F3]'
                    }`}
                  >
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <span
                          className={`w-8 h-8 rounded-full text-[#FAF8F4] text-xs font-medium flex items-center justify-center shrink-0 ring-1 ring-[#D4B475]/30 ${
                            disabled
                              ? 'bg-[#A8A29E]'
                              : d.role === 'lead'
                              ? 'bg-gradient-to-br from-[#166660] to-[#0D4440]'
                              : 'bg-gradient-to-br from-[#2B3533] to-[#1A201F]'
                          }`}
                        >
                          {d.avatarInitials}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-medium text-[#1A1816]">{d.name}</span>
                            {isSelf && (
                              <span className="px-1.5 py-0.5 rounded bg-[#E9F3F1] text-[#135B56] text-[10px] font-medium">
                                当前账号
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[#7A756D] font-mono truncate">
                            {d.email}
                            {d.phone ? ` · ${d.phone}` : ''}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-4">
                      {d.role === 'lead' ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-[#E9F3F1] text-[#135B56] text-[11px] font-medium">
                          <Shield className="w-3 h-3" />
                          设计主管
                        </span>
                      ) : d.role === 'reviewer' ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-[#FEF3C7] text-[#B45309] text-[11px] font-medium">
                          <Eye className="w-3 h-3" />
                          公司审核人员
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-[#F2EFE8] text-[#5C5954] text-[11px] font-medium">
                          <User className="w-3 h-3" />
                          设计师
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-3.5">
                      <div className="text-[#111318] font-medium">{d.group}</div>
                      <div className="text-[11px] text-[#868C98] truncate max-w-[210px]">
                        {d.specialty}
                      </div>
                    </td>

                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            disabled ? 'bg-[#EF4444]' : 'bg-[#10B981]'
                          }`}
                        />
                        <span
                          className={`font-medium ${
                            disabled ? 'text-[#B91C1C]' : 'text-[#111318]'
                          }`}
                        >
                          {disabled ? '已停用' : '正常'}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#868C98] mt-0.5">
                        {d.lastLoginAt || '未登录'}
                      </div>
                    </td>

                    <td className="px-4 py-3.5 text-center">
                      <button
                        onClick={() => onViewDesignerTasks(d.id)}
                        title="查看该员工负责的任务"
                        className="inline-flex flex-col items-center hover:underline cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-1 font-mono">
                          <span className="font-semibold text-[#0F5F5B]">{liveInProgress}</span>
                          <span className="text-[#868C98]">/ {liveDone}</span>
                          <ArrowUpRight className="w-3 h-3 text-[#868C98]" />
                        </span>
                        {livePending > 0 && (
                          <span className="text-[10px] text-[#868C98]">{livePending} 待开始</span>
                        )}
                      </button>
                    </td>

                    <td className="px-4 py-3.5 text-right font-mono text-[#111318]">
                      <span>{d.avgLineartHours.toFixed(1)}h</span>
                      <span className="text-[#9CA3AF] mx-1">/</span>
                      <span>{d.avgDeepenHours.toFixed(1)}h</span>
                    </td>

                    <td className="px-6 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          title="编辑员工信息"
                          onClick={() => openEdit(d)}
                          className="p-1.5 rounded-lg text-[#666D7A] hover:text-[#111318] hover:bg-[#F0F2F5] cursor-pointer transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          title="重置登录密码"
                          onClick={() => openResetPwd(d)}
                          className="p-1.5 rounded-lg text-[#666D7A] hover:text-[#0F5F5B] hover:bg-[#EBF5F4] cursor-pointer transition-colors"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                        </button>
                        {!isSelf && (
                          <button
                            title={disabled ? '启用该账号' : '停用该账号'}
                            onClick={() => onToggleStatus(d.id)}
                            className={`p-1.5 rounded-lg cursor-pointer transition-colors ${
                              disabled
                                ? 'text-[#0F5F5B] hover:bg-[#EBF5F4]'
                                : 'text-[#666D7A] hover:text-[#B45309] hover:bg-[#FEF3C7]'
                            }`}
                          >
                            {disabled ? (
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            ) : (
                              <Ban className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                        {!isSelf &&
                          (confirmDeleteId === d.id ? (
                            tasks.some((t) => t.assigneeId === d.id) ? (
                              <span className="inline-flex items-center gap-1.5 text-[11px] text-[#B45309]">
                                <span>名下有项目，请先转派或停用</span>
                                <button
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="text-[#868C98] hover:text-[#111318] cursor-pointer"
                                >
                                  知道了
                                </button>
                              </span>
                            ) : (
                              <button
                                onClick={() => {
                                  onDeleteDesigner(d.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="px-2 py-1 rounded-md bg-[#FEF2F2] text-[11px] font-medium text-[#B91C1C] hover:bg-[#FEE2E2] cursor-pointer"
                              >
                                确认删除
                              </button>
                            )
                          ) : (
                            <button
                              title="删除员工账号"
                              onClick={() => setConfirmDeleteId(d.id)}
                              className="p-1.5 rounded-lg text-[#666D7A] hover:text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          ))}
                      </div>
                    </td>
                  </tr>
                );
              })}

              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-xs text-[#868C98]">
                    未找到匹配的员工账号
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Employee Modal */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 bg-black/35 backdrop-blur-[3px] flex items-center justify-center p-4"
          onClick={() => setShowModal(false)}
        >
          <div
            className="bg-white rounded-2xl border border-black/[0.08] w-full max-w-lg overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-black/[0.06] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#111318]">
                {editingId ? '编辑员工与账号信息' : '新增员工账号'}
              </h3>
              <button
                onClick={() => setShowModal(false)}
                className="p-1 rounded-lg hover:bg-[#F5F6F8] text-[#868C98] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-[#525866] mb-1">
                    姓名 <span className="text-[#B91C1C]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (formError) setFormError('');
                    }}
                    placeholder="例：许嘉禾"
                    className="w-full px-3 py-2 rounded-xl border border-black/[0.1] text-xs focus:outline-none focus:border-[#0F5F5B]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#525866] mb-1">
                    登录邮箱 / 账号 <span className="text-[#B91C1C]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (formError) setFormError('');
                    }}
                    placeholder="例：xu.jh@boyun.cn"
                    className="w-full px-3 py-2 rounded-xl border border-black/[0.1] text-xs font-mono focus:outline-none focus:border-[#0F5F5B]"
                  />
                </div>
              </div>

              {!editingId && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-[#525866]">
                      初始登录密码 <span className="text-[#B91C1C]">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setInitialPassword(generateRandomPassword());
                        setShowInitPwd(true);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] text-[#0F5F5B] hover:underline cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      随机生成
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showInitPwd ? 'text' : 'password'}
                      required
                      value={initialPassword}
                      onChange={(e) => setInitialPassword(e.target.value)}
                      placeholder="至少 4 位"
                      className="w-full pl-3 pr-9 py-2 rounded-xl border border-black/[0.1] text-xs font-mono focus:outline-none focus:border-[#0F5F5B]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowInitPwd((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#868C98] hover:text-[#111318] cursor-pointer"
                    >
                      {showInitPwd ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#525866] mb-1.5">角色权限</label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={editingId === currentUserId}
                    onClick={() => setRole('designer')}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-55 ${
                      role === 'designer'
                        ? 'border-[#0F5F5B] bg-[#EBF5F4]/60'
                        : 'border-black/[0.08] hover:border-black/20'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#111318]">
                      <User className="w-3.5 h-3.5 text-[#525866]" />
                      设计师
                    </div>
                    <div className="text-[11px] text-[#666D7A] mt-0.5">
                      仅查看本人项目与配置个人 Key
                    </div>
                  </button>
                  <button
                    type="button"
                    disabled={editingId === currentUserId}
                    onClick={() => setRole('reviewer')}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-55 ${
                      role === 'reviewer'
                        ? 'border-[#D97706] bg-[#FEF3C7]/60'
                        : 'border-black/[0.08] hover:border-black/20'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#111318]">
                      <Eye className="w-3.5 h-3.5 text-[#B45309]" />
                      公司审核人员
                    </div>
                    <div className="text-[11px] text-[#666D7A] mt-0.5">
                      只读查看全部项目并可扎图钉批注
                    </div>
                  </button>
                  <button
                    type="button"
                    disabled={editingId === currentUserId}
                    onClick={() => setRole('lead')}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-55 ${
                      role === 'lead'
                        ? 'border-[#0F5F5B] bg-[#EBF5F4]/60'
                        : 'border-black/[0.08] hover:border-black/20'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#111318]">
                      <Shield className="w-3.5 h-3.5 text-[#0F5F5B]" />
                      设计主管
                    </div>
                    <div className="text-[11px] text-[#666D7A] mt-0.5">
                      管理全员项目、员工账号与企业 Key
                    </div>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-[#525866]">专业小组</label>
                    {!addingInlineGroup && (
                      <button
                        type="button"
                        onClick={() => {
                          setAddingInlineGroup(true);
                          setInlineGroupName('');
                          setInlineGroupError('');
                        }}
                        className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[#0F5F5B] hover:underline cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        新建小组
                      </button>
                    )}
                  </div>
                  {addingInlineGroup ? (
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          autoFocus
                          value={inlineGroupName}
                          onChange={(e) => {
                            setInlineGroupName(e.target.value);
                            if (inlineGroupError) setInlineGroupError('');
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleConfirmInlineGroup();
                            } else if (e.key === 'Escape') {
                              setAddingInlineGroup(false);
                            }
                          }}
                          placeholder="输入新小组名称"
                          className="flex-1 min-w-0 px-2.5 py-2 rounded-xl border border-[#0F5F5B] text-xs focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={handleConfirmInlineGroup}
                          className="px-2.5 py-2 rounded-xl bg-[#0F5F5B] text-white text-xs font-medium cursor-pointer shrink-0"
                        >
                          确定
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAddingInlineGroup(false);
                            setInlineGroupError('');
                          }}
                          className="p-2 rounded-xl border border-black/[0.1] text-[#868C98] hover:text-[#111318] cursor-pointer shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {inlineGroupError && (
                        <div className="text-[11px] text-[#B91C1C]">{inlineGroupError}</div>
                      )}
                    </div>
                  ) : (
                    <StudioSelect
                      value={group}
                      onChange={(val) => setGroup(val)}
                      className="w-full"
                      options={allGroups.map((g) => ({ value: g, label: g }))}
                    />
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#525866] mb-1">
                    手机号（选填）
                  </label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="例：138-0000-0000"
                    className="w-full px-3 py-2 rounded-xl border border-black/[0.1] text-xs font-mono focus:outline-none focus:border-[#0F5F5B]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#525866] mb-1">擅长方向</label>
                <input
                  type="text"
                  value={specialty}
                  onChange={(e) => setSpecialty(e.target.value)}
                  placeholder="例：青铜纹样转译 · 金属徽章"
                  className="w-full px-3 py-2 rounded-xl border border-black/[0.1] text-xs focus:outline-none focus:border-[#0F5F5B]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#525866] mb-1">
                  协同设计软件（逗号分隔）
                </label>
                <input
                  type="text"
                  value={softwareText}
                  onChange={(e) => setSoftwareText(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-black/[0.1] text-xs focus:outline-none focus:border-[#0F5F5B]"
                />
              </div>

              {formError && <div className="text-xs text-[#B91C1C]">{formError}</div>}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-3.5 py-2 rounded-xl border border-black/[0.1] text-xs text-[#525866] hover:bg-[#F5F6F8] cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#0F5F5B] hover:bg-[#0B4A47] text-white text-xs font-medium cursor-pointer"
                >
                  {editingId ? '保存修改' : '创建并启用账号'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Group Management Modal */}
      {showGroupModal && (
        <div
          className="fixed inset-0 z-50 bg-black/35 backdrop-blur-[3px] flex items-center justify-center p-4"
          onClick={() => setShowGroupModal(false)}
        >
          <div
            className="bg-white rounded-2xl border border-black/[0.08] w-full max-w-md overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-black/[0.06] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#111318]">专业小组管理</h3>
              <button
                onClick={() => setShowGroupModal(false)}
                className="p-1 rounded-lg hover:bg-[#F5F6F8] text-[#868C98] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {/* Create new group */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const clean = newGroupInput.trim();
                  if (!clean) {
                    setGroupModalError('请输入小组名称');
                    return;
                  }
                  if (allGroups.includes(clean)) {
                    setGroupModalError('该小组名称已存在');
                    return;
                  }
                  onAddGroup(clean);
                  setNewGroupInput('');
                  setGroupModalError('');
                }}
                className="space-y-1.5"
              >
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newGroupInput}
                    onChange={(e) => {
                      setNewGroupInput(e.target.value);
                      if (groupModalError) setGroupModalError('');
                    }}
                    placeholder="新建小组名称，如：IP 联名组 / 空间美陈组"
                    className="flex-1 px-3 py-2 rounded-xl border border-black/[0.1] text-xs focus:outline-none focus:border-[#0F5F5B]"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-[#0F5F5B] hover:bg-[#0B4A47] text-white text-xs font-medium cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    添加
                  </button>
                </div>
                {groupModalError && <div className="text-[11px] text-[#B91C1C]">{groupModalError}</div>}
              </form>

              {/* Group list with rename & delete */}
              <div className="divide-y divide-black/[0.05] max-h-72 overflow-y-auto rounded-xl border border-black/[0.06]">
                {allGroups.map((g) => {
                  const memberCount = designers.filter((d) => d.group === g).length;
                  const isRenaming = renamingGroup === g;
                  return (
                    <div
                      key={g}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs hover:bg-[#FAFBFD]"
                    >
                      {isRenaming ? (
                        <div className="flex items-center gap-1.5 flex-1">
                          <input
                            type="text"
                            autoFocus
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                const clean = renameDraft.trim();
                                if (clean && clean !== g && !allGroups.includes(clean)) {
                                  onRenameGroup(g, clean);
                                  if (groupFilter === g) setGroupFilter(clean);
                                }
                                setRenamingGroup(null);
                              } else if (e.key === 'Escape') {
                                setRenamingGroup(null);
                              }
                            }}
                            className="flex-1 px-2.5 py-1 rounded-lg border border-[#0F5F5B] text-xs focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const clean = renameDraft.trim();
                              if (clean && clean !== g && !allGroups.includes(clean)) {
                                onRenameGroup(g, clean);
                                if (groupFilter === g) setGroupFilter(clean);
                              }
                              setRenamingGroup(null);
                            }}
                            className="px-2 py-1 rounded-lg bg-[#0F5F5B] text-white text-[11px] cursor-pointer"
                          >
                            保存
                          </button>
                          <button
                            type="button"
                            onClick={() => setRenamingGroup(null)}
                            className="text-[11px] text-[#868C98] hover:text-[#111318] cursor-pointer"
                          >
                            取消
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-medium text-[#111318] truncate">{g}</span>
                            <span className="text-[11px] text-[#868C98] font-mono shrink-0">
                              {memberCount} 人
                            </span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              title="重命名小组"
                              onClick={() => {
                                setRenamingGroup(g);
                                setRenameDraft(g);
                              }}
                              className="p-1.5 rounded-lg text-[#666D7A] hover:text-[#111318] hover:bg-[#F0F2F5] cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              title={
                                memberCount > 0
                                  ? `该小组还有 ${memberCount} 名成员，请先移至其他小组后再删除`
                                  : '删除小组'
                              }
                              disabled={memberCount > 0 || allGroups.length <= 1}
                              onClick={() => {
                                onDeleteGroup(g);
                                if (groupFilter === g) setGroupFilter('all');
                              }}
                              className="p-1.5 rounded-lg text-[#666D7A] hover:text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="text-[11px] text-[#868C98]">
                重命名小组会自动同步到组内成员；仅当小组内无成员时可删除。
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/35 backdrop-blur-[3px] flex items-center justify-center p-4"
          onClick={() => setResetTarget(null)}
        >
          <div
            className="bg-white rounded-2xl border border-black/[0.08] w-full max-w-sm overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-black/[0.06] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#111318]">重置登录密码</h3>
              <button
                onClick={() => setResetTarget(null)}
                className="p-1 rounded-lg hover:bg-[#F5F6F8] text-[#868C98] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmResetPwd} className="p-6 space-y-4">
              <div className="rounded-xl bg-[#F7F8FA] border border-black/[0.05] px-3.5 py-2.5 text-xs">
                <div className="font-medium text-[#111318]">{resetTarget.name}</div>
                <div className="text-[11px] text-[#666D7A] font-mono mt-0.5">
                  {resetTarget.email}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-[#525866]">新密码</label>
                  <button
                    type="button"
                    onClick={() => setNewPassword(generateRandomPassword())}
                    className="inline-flex items-center gap-1 text-[11px] text-[#0F5F5B] hover:underline cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    重新生成
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    required
                    minLength={4}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="flex-1 px-3 py-2 rounded-xl border border-black/[0.1] text-xs font-mono focus:outline-none focus:border-[#0F5F5B]"
                  />
                  <button
                    type="button"
                    onClick={handleCopyPwd}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-black/[0.1] text-xs text-[#525866] hover:bg-[#F5F6F8] cursor-pointer shrink-0"
                  >
                    {copiedPwd ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#0F5F5B]" />
                        已复制
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        复制
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="px-3.5 py-2 rounded-xl border border-black/[0.1] text-xs text-[#525866] hover:bg-[#F5F6F8] cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#0F5F5B] hover:bg-[#0B4A47] text-white text-xs font-medium cursor-pointer"
                >
                  确认重置
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
