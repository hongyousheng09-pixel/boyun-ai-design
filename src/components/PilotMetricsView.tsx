import React, { useEffect, useState } from 'react';
import {
  Sparkles,
  ArrowRight,
  Activity,
  Settings2,
  X,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Wifi,
  Lock,
  KeyRound,
  Building2,
  User,
  Trash2,
  Clock,
  Plus,
  Database,
  RotateCcw,
} from 'lucide-react';
import type {
  AIModelConfig,
  KeyPriority,
  ModelApiConfig,
  ModelId,
  ModelProtocol,
  StageRoutingRule,
  UserRole,
} from '../types';
import { api, type AiCallLogRecord, type RuntimeMetrics } from '../api';
import { StudioSelect } from './StudioSelect';
import { ModelBrandIcon } from './ModelBrandIcon';

interface ModelCenterViewProps {
  models: AIModelConfig[];
  routingRules?: StageRoutingRule[];
  callLogs?: AiCallLogRecord[];
  metrics?: RuntimeMetrics;
  currentRole: UserRole;
  currentDesignerName: string;
  onToggleModel: (modelId: ModelId) => void;
  onAddModel?: (payload: {
    id?: string;
    name: string;
    shortName?: string;
    monogram?: string;
    tagline: string;
    accentColor?: string;
    protocol?: ModelProtocol;
    endpoint: string;
    modelVersion?: string;
    companyApiKey?: string;
    companySecretKey?: string;
    personalApiKey?: string;
    monthlyQuotaPerUser?: number;
  }) => Promise<void>;
  onDeleteModel?: (modelId: ModelId) => Promise<void>;
  onUpdateRouting?: (rules: StageRoutingRule[]) => Promise<void>;
  onUpdateModelConfig: (
    modelId: ModelId,
    apiConfig: ModelApiConfig,
    customToast?: string,
    meta?: { name?: string; shortName?: string; tagline?: string; protocol?: ModelProtocol }
  ) => void;
}

const NEW_MODEL_TEMPLATES: {
  id: string;
  name: string;
  shortName: string;
  monogram: string;
  accentColor: string;
  protocol: ModelProtocol;
  endpoint: string;
  modelVersion: string;
  tagline: string;
}[] = [
  {
    id: 'openrouter',
    name: 'OpenRouter（聚合 200+）',
    shortName: 'OpenRouter',
    monogram: 'OR',
    accentColor: '#4F46E5',
    protocol: 'openai_compat',
    endpoint: 'https://openrouter.ai/api/v1',
    modelVersion: 'google/gemini-4-neon',
    tagline: '一个 Key 接入全球 200+ 模型（GPT-6.3 / Gemini 4 / Claude 5.5 / Flux 2），自动拉取列表',
  },
  {
    id: 'siliconflow',
    name: '硅基流动 SiliconFlow',
    shortName: '硅基流动',
    monogram: 'SF',
    accentColor: '#6D28D9',
    protocol: 'openai_compat',
    endpoint: 'https://api.siliconflow.cn/v1',
    modelVersion: 'black-forest-labs/FLUX.1-schnell',
    tagline: '国内直连高速聚合平台 · 支持 Flux / DeepSeek / Qwen / Kolors 等',
  },
  {
    id: 'claude',
    name: 'Claude 5.5',
    shortName: 'Claude',
    monogram: 'CL',
    accentColor: '#D97757',
    protocol: 'openai_compat',
    endpoint: 'https://api.anthropic.com/v1',
    modelVersion: 'claude-opus-5-5',
    tagline: '长文本策划与方案分析 · Claude Opus 5.5 / Sonnet 5.5',
  },
  {
    id: 'gemini',
    name: 'Gemini 4',
    shortName: 'Gemini',
    monogram: 'Gem',
    accentColor: '#1A73E8',
    protocol: 'openai_compat',
    endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai',
    modelVersion: 'gemini-4-neon',
    tagline: 'Gemini 4 Neon / Carbon / Hydrogen 多模态创意与生图',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek V4 Pro',
    shortName: 'DeepSeek',
    monogram: 'DS',
    accentColor: '#2E5AAC',
    protocol: 'openai_compat',
    endpoint: 'https://api.deepseek.com/v1',
    modelVersion: 'deepseek-v4-pro',
    tagline: 'DeepSeek V4 Pro / Flash 中文寓意提炼与深度推理',
  },
  {
    id: 'wanxiang',
    name: '通义万相',
    shortName: '通义万相',
    monogram: '万',
    accentColor: '#615CED',
    protocol: 'openai_compat',
    endpoint: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    modelVersion: 'wanx2.1-t2i-turbo',
    tagline: '阿里云文生图 · 国风插画与中文字体渲染稳定',
  },
  {
    id: 'flux',
    name: 'Flux Pro',
    shortName: 'Flux',
    monogram: 'FLX',
    accentColor: '#1E293B',
    protocol: 'openai_compat',
    endpoint: 'https://api.bfl.ml/v1/flux-pro-1.1',
    modelVersion: 'flux-pro-1.1',
    tagline: '写实棚拍光影 · 金属/玉石/陶瓷微距质感表现极佳',
  },
  {
    id: 'kling',
    name: '可灵 Kling',
    shortName: '可灵',
    monogram: '灵',
    accentColor: '#0D9488',
    protocol: 'custom_rest',
    endpoint: 'https://api.klingai.com/v1/videos/image2video',
    modelVersion: 'kling-v1-6',
    tagline: '图生产品展示短视频 · 展台运镜与流光动效生成',
  },
  {
    id: 'custom-ai',
    name: '自定义任意 AI / 中转站',
    shortName: '自定义 AI',
    monogram: 'AI',
    accentColor: '#2563EB',
    protocol: 'openai_compat',
    endpoint: 'https://api.your-provider.com/v1',
    modelVersion: '',
    tagline: '支持 Kimi、智谱 GLM、MiniMax、Grok、One-API / New-API 等任意兼容接口',
  },
];

const QUICK_VERSION_SUGGESTIONS: Record<string, string[]> = {
  chatgpt: ['gpt-6.3-astra', 'gpt-6.2-sol', 'gpt-6-luna', 'gpt-image-1', 'claude-opus-5-5', 'gemini-4-neon'],
  jimeng: ['doubao-seedream-4-5', 'doubao-seedream-4-0', 'wanx-2-5'],
  doubao: ['doubao-seed-2-0', 'doubao-pro', 'deepseek-v4-pro', 'deepseek-flash'],
  deepseek: ['deepseek-v4-pro', 'deepseek-flash'],
  roco: ['roco-jewelry-3d-v2', 'flux-2-pro'],
};

const DEFAULT_ROUTING_SCENARIOS: StageRoutingRule[] = [
  {
    id: 'lineart',
    label: '线稿提取',
    primaryModelId: 'liblib',
    fallbackModelId: 'doubao',
    reason: '轮廓控制稳定，锚点闭合度高，导出 SVG 至 Illustrator 修改量最小。',
    exportFormat: 'SVG / AI 矢量路径 + 300DPI 透明 PNG',
  },
  {
    id: 'concept',
    label: '概念与艺术字',
    primaryModelId: 'jimeng',
    fallbackModelId: 'doubao',
    reason: '国风氛围构图与中文艺术字表现突出，批量初探时可并行切换备用引擎降本。',
    exportFormat: '高清参考图 + 种子参数快照',
  },
  {
    id: 'prompt',
    label: '寓意与提示词',
    primaryModelId: 'chatgpt',
    fallbackModelId: 'doubao',
    reason: '结合文物年代与工艺背景提炼设计卖点，将口语需求转译为精准材质光影提示词。',
    exportFormat: '结构化设计理念 + 双语提示词',
  },
  {
    id: 'jewelry',
    label: '饰品 3D 预演',
    primaryModelId: 'roco',
    fallbackModelId: 'liblib',
    reason: '针对珠宝花丝、鎏金与玉石质感专项优化，支持实时 3D 网格预演。',
    exportFormat: '3D 渲染预览 + GLB / OBJ + 分层 PSD',
  },
  {
    id: 'deepen',
    label: '多视角与局部重绘',
    primaryModelId: 'liblib',
    fallbackModelId: 'roco',
    reason: '基于锁定的产品特征档案与固定 Seed 执行同源套图及局部蒙版改色，控制纹样不漂移。',
    exportFormat: 'PSD 多图层精修包（Photoshop）',
  },
];

const getPriority = (cfg: ModelApiConfig): KeyPriority => {
  if (cfg.keyPriority) return cfg.keyPriority;
  if (cfg.usePersonalOverride && cfg.personalApiKey?.trim()) return 'personal_first';
  return cfg.keyMode === 'personal_byok' ? 'personal_first' : 'company_first';
};

export const PilotMetricsView: React.FC<ModelCenterViewProps> = ({
  models,
  routingRules,
  callLogs = [],
  metrics,
  currentRole,
  currentDesignerName,
  onToggleModel,
  onAddModel,
  onDeleteModel,
  onUpdateRouting,
  onUpdateModelConfig,
}) => {
  const activeRoutingRules =
    routingRules && routingRules.length > 0 ? routingRules : DEFAULT_ROUTING_SCENARIOS;
  const [selectedScenario, setSelectedScenario] = useState(activeRoutingRules[0].id);
  const [configModelId, setConfigModelId] = useState<ModelId | null>(null);
  const [draftConfig, setDraftConfig] = useState<ModelApiConfig | null>(null);
  const [draftMeta, setDraftMeta] = useState<{
    name: string;
    tagline: string;
    protocol: ModelProtocol;
  }>({ name: '', tagline: '', protocol: 'openai_compat' });
  const [showAddModal, setShowAddModal] = useState(false);
  const [newModelForm, setNewModelForm] = useState({
    id: '',
    name: 'DeepSeek',
    shortName: 'DeepSeek',
    monogram: 'DS',
    accentColor: '#2E5AAC',
    protocol: 'openai_compat' as ModelProtocol,
    endpoint: 'https://api.deepseek.com/v1/chat/completions',
    modelVersion: 'deepseek-chat',
    tagline: '中文文化寓意提炼 · 提示词转译 · 极低成本文本推理',
    companyApiKey: '',
    monthlyQuotaPerUser: 300,
  });
  const [addingModel, setAddingModel] = useState(false);

  // Backup & targeted single-project restore (Lead only)
  const [backups, setBackups] = useState<
    {
      backupId: string;
      label: string;
      createdAt: string;
      dbSizeBytes: number;
      uploadCount: number;
      projectCount: number;
      projects: { id: string; code: string; title: string; museum: string }[];
    }[]
  >([]);
  const [loadingBackups, setLoadingBackups] = useState(false);
  const [creatingBackup, setCreatingBackup] = useState(false);
  const [selectedBackupId, setSelectedBackupId] = useState('');
  const [selectedRestoreTaskId, setSelectedRestoreTaskId] = useState('');
  const [restoringProject, setRestoringProject] = useState(false);
  const [backupNotice, setBackupNotice] = useState('');

  const isLead = currentRole === 'lead';

  const loadBackups = async () => {
    if (!isLead) return;
    setLoadingBackups(true);
    try {
      const res = await api.getBackups();
      setBackups(res.backups || []);
      if (res.backups?.length && !selectedBackupId) {
        setSelectedBackupId(res.backups[0].backupId);
        if (res.backups[0].projects?.length) {
          setSelectedRestoreTaskId(res.backups[0].projects[0].id);
        }
      }
    } catch {
      // ignore
    } finally {
      setLoadingBackups(false);
    }
  };

  useEffect(() => {
    if (isLead) {
      void loadBackups();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLead]);

  const handleCreateBackup = async () => {
    setCreatingBackup(true);
    setBackupNotice('');
    try {
      const res = await api.createBackup(`控制台手动备份（${currentDesignerName}）`);
      setBackupNotice(
        `已创建全量备份 ${res.backup.backupId}（含 ${res.backup.projectCount} 个项目、${res.backup.uploadCount} 个素材文件）`
      );
      await loadBackups();
      setSelectedBackupId(res.backup.backupId);
      if (res.backup.projects?.length) {
        setSelectedRestoreTaskId(res.backup.projects[0].id);
      }
    } catch (err) {
      setBackupNotice(err instanceof Error ? err.message : '创建备份失败');
    } finally {
      setCreatingBackup(false);
    }
  };

  const handleRestoreSelectedProject = async () => {
    if (!selectedBackupId || !selectedRestoreTaskId) return;
    setRestoringProject(true);
    setBackupNotice('');
    try {
      const res = await api.restoreProjectFromBackup(selectedBackupId, selectedRestoreTaskId);
      setBackupNotice(
        `已从备份 ${res.backupId} 定向恢复项目「${res.restoredTask.title}」（恢复快照 ${res.restoredSnapshots} 条，补回素材 ${res.restoredFiles} 个），刷新项目列表即可查看`
      );
    } catch (err) {
      setBackupNotice(err instanceof Error ? err.message : '定向恢复失败');
    } finally {
      setRestoringProject(false);
    }
  };
  const [modalTab, setModalTab] = useState<'company' | 'personal'>('company');
  const [showKey, setShowKey] = useState(false);
  const [showSecret, setShowSecret] = useState(false);
  const [pingState, setPingState] = useState<'idle' | 'testing' | 'ok' | 'fail'>('idle');
  const [pingMessage, setPingMessage] = useState('');

  const currentScenario =
    activeRoutingRules.find((s) => s.id === selectedScenario) ?? activeRoutingRules[0];
  const activeConfigModel = models.find((m) => m.id === configModelId) ?? null;

  const totalCalls = models.reduce((acc, m) => acc + m.pilotCallsThisWeek, 0);
  const maxCalls = Math.max(...models.map((m) => m.pilotCallsThisWeek), 1);
  const enabledModels = models.filter((m) => m.enabled);
  const avgGenSec =
    enabledModels.length > 0
      ? (enabledModels.reduce((acc, m) => acc + m.avgLatencySec, 0) / enabledModels.length).toFixed(1)
      : '0.0';

  const sanitizeWorkflowId = (val?: string) => {
    const clean = String(val || '').trim();
    return clean.includes('@') ? '' : clean;
  };

  const openConfigModal = (model: AIModelConfig, initialTab?: 'company' | 'personal') => {
    const resolvedPriority = getPriority(model.apiConfig);
    setConfigModelId(model.id);
    setDraftConfig({
      ...model.apiConfig,
      workflowLineartId: sanitizeWorkflowId(model.apiConfig.workflowLineartId),
      workflowDeepenId: sanitizeWorkflowId(model.apiConfig.workflowDeepenId),
      personalWorkflowId: sanitizeWorkflowId(model.apiConfig.personalWorkflowId),
      keyPriority: resolvedPriority,
    });
    setDraftMeta({
      name: model.name,
      tagline: model.tagline,
      protocol:
        model.protocol ||
        (model.id === 'liblib'
          ? 'liblib'
          : model.id === 'jimeng' || model.id === 'doubao'
            ? 'volcengine'
            : 'openai_compat'),
    });
    setModalTab(initialTab ?? (isLead ? 'company' : 'personal'));
    setShowKey(false);
    setShowSecret(false);
    setPingState('idle');
    setPingMessage('');
  };

  const handleQuickPrioritySwitch = (model: AIModelConfig, nextPriority: KeyPriority) => {
    const current = getPriority(model.apiConfig);
    if (current === nextPriority) return;
    const hasPersonal = !!model.apiConfig.personalApiKey?.trim();
    const updated: ModelApiConfig = {
      ...model.apiConfig,
      keyPriority: nextPriority,
      usePersonalOverride: nextPriority === 'personal_first',
    };
    const msg =
      nextPriority === 'personal_first'
        ? hasPersonal
          ? `${model.name} 已切换为：个人 Key 优先`
          : `${model.name} 已设为个人 Key 优先（尚未绑定个人 Key，将暂用公司池兜底）`
        : `${model.name} 已切换为：公司 Key 优先`;
    onUpdateModelConfig(model.id, updated, msg);
  };

  const handleConnectivityTest = async () => {
    if (!draftConfig || !activeConfigModel) return;
    const isPersonalCustom = !isLead && Boolean(activeConfigModel.canManageEngine);
    const testingPersonal = !isLead || modalTab === 'personal';
    const keyToCheck = testingPersonal
      ? draftConfig.personalApiKey ?? ''
      : draftConfig.apiKey;
    const secretToCheck = testingPersonal
      ? draftConfig.personalSecretKey ?? ''
      : draftConfig.secretKey ?? '';
    const endpointToCheck =
      testingPersonal && !isPersonalCustom && draftConfig.personalEndpoint?.trim()
        ? draftConfig.personalEndpoint.trim()
        : draftConfig.endpoint.trim();
    const versionToCheck =
      testingPersonal && !isPersonalCustom && draftConfig.personalModelVersion?.trim()
        ? draftConfig.personalModelVersion.trim()
        : draftConfig.modelVersion;

    if (!endpointToCheck) {
      setPingState('fail');
      setPingMessage('请先填写完整的接口 Endpoint 地址');
      return;
    }

    setPingState('testing');
    setPingMessage(`正在通过后端网关向 ${activeConfigModel.name} 发起真实连通性检测...`);
    try {
      const res = await api.testModelConnection(activeConfigModel.id, {
        endpoint: endpointToCheck,
        apiKey: keyToCheck.trim(),
        secretKey: secretToCheck.trim(),
        modelVersion: versionToCheck,
      });
      if (res.ok) {
        setPingState('ok');
        setPingMessage(res.message);
        setDraftConfig((prev) =>
          prev
            ? {
                ...prev,
                lastTestedAt: '刚刚',
                lastLatencyMs: res.latencyMs,
              }
            : prev
        );
      } else {
        setPingState('fail');
        setPingMessage(res.message);
      }
    } catch (err) {
      setPingState('fail');
      setPingMessage(err instanceof Error ? err.message : '后端网关连通性检测失败');
    }
  };

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    if (!configModelId || !draftConfig || !activeConfigModel) return;
    const priority = getPriority(draftConfig);
    const canEditMeta = isLead || Boolean(activeConfigModel.canManageEngine);
    const nextName = draftMeta.name.trim() || activeConfigModel.name;
    onUpdateModelConfig(
      configModelId,
      {
        ...draftConfig,
        workflowLineartId: sanitizeWorkflowId(draftConfig.workflowLineartId),
        workflowDeepenId: sanitizeWorkflowId(draftConfig.workflowDeepenId),
        personalWorkflowId: sanitizeWorkflowId(draftConfig.personalWorkflowId),
        keyPriority: priority,
        usePersonalOverride: priority === 'personal_first',
      },
      `已保存 ${nextName} 配置（当前：${
        priority === 'personal_first' ? '个人 Key 优先' : '公司 Key 优先'
      }）`,
      canEditMeta
        ? {
            name: nextName,
            shortName: nextName.slice(0, 12),
            tagline: draftMeta.tagline.trim() || activeConfigModel.tagline,
            protocol: draftMeta.protocol,
          }
        : undefined
    );
    setConfigModelId(null);
  };

  const handleCreateCustomModel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddModel || !newModelForm.name.trim() || !newModelForm.endpoint.trim()) return;
    setAddingModel(true);
    try {
      const trimmedKey = newModelForm.companyApiKey.trim();
      await onAddModel({
        id: newModelForm.id || undefined,
        name: newModelForm.name.trim(),
        shortName: newModelForm.shortName.trim() || newModelForm.name.trim().slice(0, 10),
        monogram: newModelForm.monogram.trim() || newModelForm.name.trim().slice(0, 3),
        accentColor: newModelForm.accentColor,
        protocol: newModelForm.protocol,
        endpoint: newModelForm.endpoint.trim(),
        modelVersion: newModelForm.modelVersion.trim(),
        tagline: newModelForm.tagline.trim() || '自定义第三方 AI 引擎',
        companyApiKey: isLead ? trimmedKey : '',
        personalApiKey: isLead ? '' : trimmedKey,
        monthlyQuotaPerUser: newModelForm.monthlyQuotaPerUser,
      });
      setNewModelForm((prev) => ({ ...prev, companyApiKey: '' }));
      setShowAddModal(false);
    } finally {
      setAddingModel(false);
    }
  };

  const handleChangeStageModel = (
    scenarioId: string,
    field: 'primaryModelId' | 'fallbackModelId',
    nextModelId: ModelId
  ) => {
    if (!onUpdateRouting) return;
    const nextRules = activeRoutingRules.map((r) =>
      r.id === scenarioId ? { ...r, [field]: nextModelId } : r
    );
    onUpdateRouting(nextRules);
  };

  return (
    <div className="w-full px-6 md:px-8 xl:px-10 2xl:px-12 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-5 border-b border-[#1D2129]/[0.065]">
        <div>
          <h1 className="text-[20px] font-semibold tracking-tight text-[#1D2129] leading-snug">
            模型中心
          </h1>
          <p className="text-[13px] text-[#64748B] mt-1.5">
            {isLead
              ? '管理第三方 AI 引擎接入、配额与环节路由，支持按引擎自由选择公司 Key 或个人 Key 优先'
              : `自由新增第三方 AI 模型、配置个人接口与 API Key，并按引擎切换「公司优先」或「个人优先」（${currentDesignerName}）`}
          </p>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          {onAddModel && (
            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="studio-btn-primary inline-flex items-center gap-1.5 text-xs font-medium px-4 py-2 rounded-md cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              新增 / 接入新模型
            </button>
          )}
          <span
            className={`inline-flex items-center gap-1.5 text-xs font-medium px-4 py-2 rounded-md ${
              isLead
                ? 'bg-white border border-[#1D2129]/[0.1] text-[#1D2129]'
                : 'bg-[#EFF6FF] text-[#2563EB] border border-[#2563EB]/15'
            }`}
          >
            {isLead ? <Building2 className="w-3.5 h-3.5 text-[#2563EB]" /> : <User className="w-3.5 h-3.5" />}
            {isLead ? '管理员视图' : currentDesignerName}
          </span>
        </div>
      </div>

      {/* Runtime Monitoring Strip (100% Real SQLite + Uploads Disk Metrics) */}
      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <div className="studio-card rounded-lg px-4 py-4 relative overflow-hidden">
          <span className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#2563EB]/70 via-[#2563EB]/20 to-transparent" />
          <div className="text-[11px] font-medium text-[#86909C]">引擎在线与密钥接入</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-[24px] font-semibold text-[#1D2129] leading-none">
              {enabledModels.length} / {models.length}
            </span>
            <span className="text-[10.5px] text-[#2563EB] font-medium bg-[#EFF6FF] px-1.5 py-0.5 rounded-full">
              公司 Key {metrics?.configuredCompanyKeys ?? 0}
            </span>
          </div>
        </div>
        <div className="studio-card rounded-lg px-5 py-4.5 relative overflow-hidden">
          <span className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#2563EB]/70 via-[#2563EB]/20 to-transparent" />
          <div className="text-[11px] font-medium text-[#86909C]">近 7 日调用与均耗时</div>
          <div className="mt-2 flex items-baseline gap-2.5">
            <span className="text-[22px] font-semibold font-mono text-[#1D2129] leading-none">
              {metrics?.totalCalls7d ?? totalCalls}
              <span className="text-xs font-sans font-normal text-[#86909C] ml-1">次</span>
            </span>
            <span className="text-[11px] text-[#86909C]">
              {metrics?.avgLatencyMs
                ? `实测均耗 ${metrics.avgLatencyMs >= 1000 ? `${(metrics.avgLatencyMs / 1000).toFixed(1)}s` : `${metrics.avgLatencyMs}ms`}`
                : `预计均耗 ${avgGenSec}s`}
            </span>
          </div>
        </div>
        <div className="studio-card rounded-lg px-5 py-4.5 relative overflow-hidden">
          <span className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#2563EB]/70 via-[#2563EB]/20 to-transparent" />
          <div className="text-[11px] font-medium text-[#86909C]">近 7 日调用成功率</div>
          <div className="mt-2 flex items-baseline gap-2.5">
            <span className="text-[22px] font-semibold font-mono text-[#2563EB] leading-none">
              {metrics ? `${metrics.successRate}%` : '100%'}
            </span>
            <span className="text-[11px] text-[#86909C]">SQLite 实时审计</span>
          </div>
        </div>
        <div className="studio-card rounded-lg px-5 py-4.5 relative overflow-hidden">
          <span className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#2563EB]/70 via-[#2563EB]/20 to-transparent" />
          <div className="text-[11px] font-medium text-[#86909C]">本地资产库存储占用</div>
          <div className="mt-2 flex items-baseline gap-2.5">
            <span className="text-[22px] font-semibold font-mono text-[#1D2129] leading-none">
              {metrics?.storageLabel ?? '0.2 MB'}
            </span>
            <span className="text-[11px] text-[#86909C]">
              已落盘 {metrics?.uploadCount ?? 0} 份文件
            </span>
          </div>
        </div>
        <div className="studio-card rounded-lg px-4 py-4 relative overflow-hidden">
          <span className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#0284C7]/60 via-[#0284C7]/15 to-transparent" />
          <div className="text-[11px] font-medium text-[#86909C]">AI 并发监测（当前 / 峰值）</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-[24px] font-semibold text-[#1D2129] leading-none">
              {metrics?.activeConcurrency ?? 0} / {metrics?.peakConcurrency ?? 0}
            </span>
            <span className="text-[10.5px] text-[#86909C]">实时在途请求</span>
          </div>
        </div>
        <div className="studio-card rounded-lg px-4 py-4 relative overflow-hidden">
          <span className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#2563EB]/60 via-[#2563EB]/15 to-transparent" />
          <div className="text-[11px] font-medium text-[#86909C]">近 7 日算力消耗估算</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-[24px] font-semibold text-[#1D2129] leading-none">
              {metrics?.estimatedComputePoints7d ?? 0}
            </span>
            <span className="text-[10.5px] text-[#86909C]">算力点（按任务加权）</span>
          </div>
        </div>
      </div>

      {/* 5 Third-Party AI Engines Cards */}
      <div className="studio-card rounded-lg p-6 space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="text-[17px] font-semibold text-[#1D2129]">第三方 AI 引擎</h2>
          <span className="text-xs text-[#86909C] font-mono bg-[#F7F8FA] px-3 py-1 rounded-full border border-[#1D2129]/[0.06]">
            本周总调用 {totalCalls} 次
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
          {models.map((m) => {
            const priority = getPriority(m.apiConfig);
            const hasPersonalKey = !!m.apiConfig.personalApiKey?.trim();
            const hasCompanyKey = !!m.apiConfig.apiKey?.trim();

            return (
              <div
                key={m.id}
                className={`relative overflow-hidden rounded-lg border p-4.5 flex flex-col justify-between transition-all duration-200 ${
                  m.enabled
                    ? 'border-[#1D2129]/[0.08] bg-[#FFFFFF] hover:bg-white hover:shadow-[0_12px_28px_-10px_rgba(28,25,23,0.1)] hover:-translate-y-0.5'
                    : 'border-dashed border-[#1D2129]/[0.12] bg-[#F4F5F7] opacity-55'
                }`}
              >
                <span
                  className="absolute inset-x-0 top-0 h-[2.5px]"
                  style={{
                    background: m.enabled
                      ? `linear-gradient(90deg, ${m.accentColor}, ${m.accentColor}33)`
                      : '#CBD5E1',
                  }}
                />
                <div>
                  <div className="flex items-center justify-between mb-3.5">
                    <span
                      className="w-9 h-9 rounded-md bg-white border border-[#1D2129]/[0.08] flex items-center justify-center shadow-[0_3px_10px_rgba(28,25,23,0.06)]"
                    >
                      <ModelBrandIcon providerId={m.id} label={m.name} endpoint={m.apiConfig.endpoint} size={22} />
                    </span>

                    <div className="flex items-center gap-1.5">
                      {(isLead || m.canManageEngine) && m.isCustom && onDeleteModel && (
                        <button
                          type="button"
                          title="删除此自定义引擎"
                          onClick={() => {
                            if (window.confirm(`确认移除自定义模型引擎「${m.name}」？`)) {
                              onDeleteModel(m.id);
                            }
                          }}
                          className="p-1 rounded-lg text-[#9CA3AF] hover:text-[#B91C1C] hover:bg-red-50 cursor-pointer transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {isLead || m.canManageEngine ? (
                        <button
                          type="button"
                          role="switch"
                          aria-checked={m.enabled}
                          onClick={() => onToggleModel(m.id)}
                          className={`w-9 h-5 rounded-full transition-colors p-0.5 cursor-pointer ${
                            m.enabled ? 'bg-[#2563EB]' : 'bg-[#D4CFC5]'
                          }`}
                        >
                          <span
                            className={`block w-4 h-4 rounded-full bg-white shadow-xs transition-transform ${
                              m.enabled ? 'translate-x-4' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      ) : (
                        <span
                          className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${
                            m.enabled
                              ? 'bg-[#EFF6FF] text-[#2563EB]'
                              : 'bg-[#ECE9E2] text-[#86909C]'
                          }`}
                        >
                          {m.enabled ? '已启用' : '已停用'}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-1 mb-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-[14.5px] font-semibold text-[#1D2129] truncate">{m.name}</span>
                      {m.ownerUserId && (
                        <span className="text-[9.5px] px-1.5 py-0.5 rounded bg-[#FEF6E7] text-[#9A6E26] font-medium shrink-0">
                          {isLead && m.createdByName ? `${m.createdByName}` : '个人接入'}
                        </span>
                      )}
                    </div>
                    <span className="inline-flex items-center gap-1 text-[10px] font-mono text-[#64748B]">
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          !m.enabled
                            ? 'bg-stone-300'
                            : hasPersonalKey || hasCompanyKey
                              ? 'bg-emerald-500'
                              : 'bg-stone-300'
                        }`}
                      />
                      {m.apiConfig.lastLatencyMs && m.apiConfig.lastLatencyMs > 0
                        ? `${m.apiConfig.lastLatencyMs}ms`
                        : hasPersonalKey || hasCompanyKey
                          ? '已连通'
                          : '未配 Key'}
                    </span>
                  </div>

                  <p className="text-xs text-[#4E5969] leading-relaxed line-clamp-2 mb-3.5">
                    {m.tagline}
                  </p>
                </div>

                <div className="space-y-2.5 pt-3 border-t border-black/[0.05]">
                  {/* 1-Click Key Priority Selector: Company First vs Personal First */}
                  <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-[#ECEEF2]">
                    <button
                      type="button"
                      onClick={() => handleQuickPrioritySwitch(m, 'company_first')}
                      className={`py-1 rounded-md text-[11px] font-medium transition-all cursor-pointer ${
                        priority === 'company_first'
                          ? 'bg-white text-[#2563EB] shadow-2xs'
                          : 'text-[#666D7A] hover:text-[#111318]'
                      }`}
                    >
                      公司优先
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickPrioritySwitch(m, 'personal_first')}
                      className={`py-1 rounded-md text-[11px] font-medium transition-all cursor-pointer ${
                        priority === 'personal_first'
                          ? 'bg-white text-[#2563EB] shadow-2xs'
                          : 'text-[#666D7A] hover:text-[#111318]'
                      }`}
                    >
                      个人优先
                    </button>
                  </div>

                  {/* Live Key Status */}
                  <div className="flex items-center justify-between text-[10px] text-[#868C98]">
                    <span>
                      公司池：{hasCompanyKey ? `${m.apiConfig.monthlyQuotaPerUser ?? 200}/月` : '未配置'}
                    </span>
                    <span className={hasPersonalKey ? 'text-[#2563EB] font-medium' : 'text-[#9CA3AF]'}>
                      {hasPersonalKey ? '已绑个人 Key' : '未绑个人 Key'}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => openConfigModal(m)}
                    className={`w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors border ${
                      priority === 'personal_first' && !hasPersonalKey
                        ? 'bg-[#FEF6E7] border-[#D97706]/30 text-[#9A6E26] hover:bg-[#FDECC8]'
                        : 'bg-white border-black/[0.08] text-[#525866] hover:border-[#2563EB]/50 hover:text-[#2563EB]'
                    }`}
                  >
                    {isLead ? (
                      <>
                        <Settings2 className="w-3.5 h-3.5" />
                        Key 与接口配置
                      </>
                    ) : m.canManageEngine ? (
                      <>
                        <Settings2 className="w-3.5 h-3.5" />
                        编辑模型与 Key
                      </>
                    ) : (
                      <>
                        <KeyRound className="w-3.5 h-3.5" />
                        {hasPersonalKey ? '管理接口与 Key' : '配置接口与个人 Key'}
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Intelligent Routing Rule Strip (1-Click Switchable Primary & Fallback Engines) */}
        <div className="rounded-lg bg-[#F4F5F7] p-4 space-y-3 border border-[#1D2129]/[0.05]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-xs font-semibold text-[#1D2129]">环节自动路由策略</span>
              <span className="text-[11px] text-[#64748B] ml-2">
                {isLead
                  ? '可直接下拉切换各环节主力与备选模型，实时同步全团队工作台'
                  : '默认路由由主管维护，设计师可在工作台自由切换任意已接入模型'}
              </span>
            </div>
            <div className="inline-flex flex-wrap gap-1 bg-[#EAE6DD]/90 p-1 rounded-md">
              {activeRoutingRules.map((sc) => (
                <button
                  key={sc.id}
                  onClick={() => setSelectedScenario(sc.id)}
                  className={`px-3 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                    selectedScenario === sc.id
                      ? 'bg-white text-[#2563EB] shadow-[0_1px_3px_rgba(26,29,28,0.08)]'
                      : 'text-[#4E5969] hover:text-[#1D2129]'
                  }`}
                >
                  {sc.label}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-md p-4 grid grid-cols-1 md:grid-cols-12 gap-4 items-center text-xs border border-black/[0.05]">
            <div className="md:col-span-5 flex flex-wrap items-center gap-2">
              {isLead && onUpdateRouting ? (
                <>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-medium text-[#2563EB] shrink-0">主力模型</span>
                    <StudioSelect
                      size="sm"
                      value={currentScenario.primaryModelId}
                      onChange={(val) =>
                        handleChangeStageModel(currentScenario.id, 'primaryModelId', val)
                      }
                      className="w-[140px]"
                      options={models.map((m) => ({
                        value: m.id,
                        label: m.name,
                        sublabel: m.enabled ? '已启用' : '已停用',
                      }))}
                    />
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-[#868C98] shrink-0" />
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-[#64748B] shrink-0">备选</span>
                    <StudioSelect
                      size="sm"
                      value={currentScenario.fallbackModelId}
                      onChange={(val) =>
                        handleChangeStageModel(currentScenario.id, 'fallbackModelId', val)
                      }
                      className="w-[132px]"
                      options={models.map((m) => ({
                        value: m.id,
                        label: m.name,
                        sublabel: m.enabled ? '已启用' : '已停用',
                      }))}
                    />
                  </div>
                </>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#EBF5F4] text-[#2563EB] font-semibold">
                    <Sparkles className="w-3.5 h-3.5" />
                    {models.find((m) => m.id === currentScenario.primaryModelId)?.name ||
                      currentScenario.primaryModelId}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#868C98]" />
                  <span className="text-[#868C98]">
                    备选{' '}
                    {models.find((m) => m.id === currentScenario.fallbackModelId)?.name ||
                      currentScenario.fallbackModelId}
                  </span>
                </>
              )}
            </div>
            <div className="md:col-span-4 text-[#525866] leading-relaxed">
              {currentScenario.reason}
            </div>
            <div className="md:col-span-3 md:text-right font-medium text-[#111318]">
              {currentScenario.exportFormat}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Row: Usage Distribution + Recent Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 studio-card rounded-lg p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[16px] font-semibold text-[#1D2129] flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#2563EB]" />
              各引擎本周调用分布与平均响应
            </h2>
            <span className="text-xs text-[#86909C]">近 7 日统计</span>
          </div>
          <div className="space-y-4">
            {models.map((m) => {
              const pct = Math.round((m.pilotCallsThisWeek / maxCalls) * 100);
              return (
                <div key={m.id} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#1D2129] flex items-center gap-2">
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: m.accentColor }}
                      />
                      {m.name}
                    </span>
                    <span className="font-mono text-[#4E5969]">
                      {m.pilotCallsThisWeek} 次 · 均耗时 {m.avgLatencySec}s
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[#EBEDF0] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${pct}%`,
                        background: m.enabled
                          ? `linear-gradient(90deg, ${m.accentColor}, ${m.accentColor}CC)`
                          : '#D4CFC5',
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 studio-card rounded-lg p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[16px] font-semibold text-[#1D2129] flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#2563EB]" />
              最近调用记录
            </h2>
            <span className="inline-flex items-center gap-1.5 text-xs text-[#2563EB] bg-[#EFF6FF] px-2.5 py-0.5 rounded-full font-medium">
              <span className="w-1.5 h-1.5 rounded-full bg-[#2563EB]" />
              实时
            </span>
          </div>
          <div className="divide-y divide-[#1D2129]/[0.05] text-xs max-h-[300px] overflow-y-auto">
            {callLogs.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#86909C]">
                暂无调用记录 · 在「设计工作台」执行线稿提取、概念生图、局部重绘或灵感对话后将实时入库记录
              </div>
            ) : (
              callLogs.slice(0, 12).map((log) => {
                const engineName = models.find((m) => m.id === log.model_id)?.shortName || log.model_id;
                const keyLabel =
                  log.key_source === 'personal'
                    ? '个人 Key'
                    : log.key_source === 'company'
                      ? '公司池'
                      : '标准通道';
                const rawTs = (log.created_at || '').trim();
                const nowDate = new Date();
                const todayYmd = `${nowDate.getFullYear()}-${String(nowDate.getMonth() + 1).padStart(2, '0')}-${String(nowDate.getDate()).padStart(2, '0')}`;
                const timeStr =
                  rawTs.length >= 16
                    ? rawTs.slice(0, 10) === todayYmd
                      ? `今日 ${rawTs.slice(11, 16)}`
                      : rawTs.slice(5, 16)
                    : rawTs || '刚刚';
                const latencyLabel =
                  log.latency_ms >= 1000
                    ? `${(log.latency_ms / 1000).toFixed(1)}s`
                    : `${log.latency_ms}ms`;
                return (
                  <div key={log.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-medium text-[#1D2129] truncate">
                        {log.task_title ? `${log.task_title.split('·')[0].trim()} · ` : ''}
                        {log.action}
                      </div>
                      <div className="text-[11px] text-[#86909C]">
                        {timeStr} · {log.user_name} · {engineName} · {keyLabel}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#2563EB]">
                        <CheckCircle2 className="w-3 h-3" /> {latencyLabel}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Lead-Only Database & Uploads Backup / Targeted Project Restore Console */}
      {isLead && (
        <div className="w-full studio-card rounded-lg p-5 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-md bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center shrink-0">
                <Database className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-[#1D2129]">数据备份与指定项目定向恢复</h3>
                <p className="text-xs text-[#64748B] mt-0.5">
                  备份 SQLite 数据库与上传素材目录，支持从任意历史备份定向恢复单个项目（不影响其他项目）
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={creatingBackup}
              onClick={() => void handleCreateBackup()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium cursor-pointer disabled:opacity-60 shrink-0"
            >
              {creatingBackup ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Database className="w-3.5 h-3.5" />
              )}
              {creatingBackup ? '正在备份...' : '立即创建全量备份'}
            </button>
          </div>

          {backupNotice && (
            <div className="px-3.5 py-2 rounded-md bg-[#F0F6FF] border border-[#2563EB]/20 text-xs text-[#2563EB]">
              {backupNotice}
            </div>
          )}

          {loadingBackups ? (
            <div className="text-xs text-[#86909C] py-3">正在读取备份清单...</div>
          ) : backups.length === 0 ? (
            <div className="text-xs text-[#4E5969] py-3 bg-[#F7F8FA] border border-[#E5E6EB] rounded-md px-4 leading-relaxed">
              暂未创建备份包，点击右上角「立即创建全量备份」即可生成首份数据库与素材备份（也支持命令行运行{' '}
              <code className="px-1.5 py-0.5 rounded bg-white border border-[#E5E6EB] font-mono text-[11px] text-[#1D2129]">
                node server/scripts/backup-restore.mjs backup
              </code>{' '}
              配合宝塔计划任务每日自动备份）。
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end bg-[#F7F8FA] p-3.5 rounded-md border border-[#E5E6EB]">
              <div className="md:col-span-5">
                <label className="block text-[11px] text-[#4E5969] mb-1">选择历史备份包（共 {backups.length} 份）</label>
                <select
                  value={selectedBackupId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSelectedBackupId(nextId);
                    const found = backups.find((b) => b.backupId === nextId);
                    setSelectedRestoreTaskId(found?.projects?.[0]?.id || '');
                  }}
                  className="w-full px-2.5 py-2 rounded-md bg-white border border-[#D0D5DD] text-xs text-[#1D2129]"
                >
                  {backups.map((b) => (
                    <option key={b.backupId} value={b.backupId}>
                      {b.backupId} · {b.projectCount}项目 / {b.uploadCount}素材（{(b.dbSizeBytes / 1024).toFixed(0)}KB）
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-4">
                <label className="block text-[11px] text-[#4E5969] mb-1">选择要定向恢复的指定项目</label>
                <select
                  value={selectedRestoreTaskId}
                  onChange={(e) => setSelectedRestoreTaskId(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-md bg-white border border-[#D0D5DD] text-xs text-[#1D2129]"
                >
                  {(backups.find((b) => b.backupId === selectedBackupId)?.projects || []).map((p) => (
                    <option key={p.id} value={p.id}>
                      [{p.code}] {p.title}
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-3">
                <button
                  type="button"
                  disabled={restoringProject || !selectedBackupId || !selectedRestoreTaskId}
                  onClick={() => void handleRestoreSelectedProject()}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md bg-[#334155] hover:bg-[#1E293B] text-white text-xs font-medium cursor-pointer disabled:opacity-45"
                >
                  {restoringProject ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RotateCcw className="w-3.5 h-3.5" />
                  )}
                  {restoringProject ? '正在恢复...' : '定向恢复此项目'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Role-Aware API & Key Priority Configuration Modal */}
      {activeConfigModel && draftConfig && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[3px] flex items-center justify-center p-4"
          onClick={() => setConfigModelId(null)}
        >
          <div
            className="bg-white rounded-lg border border-black/[0.08] w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-black/[0.06] flex items-center justify-between sticky top-0 bg-white z-10">
              <div className="flex items-center gap-3">
                <span className="w-8 h-8 rounded-md bg-[#F7F8FA] border border-[#1D2129]/[0.08] flex items-center justify-center">
                  <ModelBrandIcon
                    providerId={activeConfigModel.id}
                    label={activeConfigModel.name}
                    endpoint={activeConfigModel.apiConfig.endpoint}
                    size={20}
                  />
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-[#111318]">
                    {activeConfigModel.name} · 密钥与调用优先级
                  </h3>
                  <p className="text-[11px] text-[#86909C]">
                    {draftConfig.lastTestedAt
                      ? `上次校验：${draftConfig.lastTestedAt}`
                      : '支持公司池与个人 Key 独立加密配置'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setConfigModelId(null)}
                className="p-1.5 rounded-lg hover:bg-[#F5F6F8] text-[#868C98] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveConfig} autoComplete="off" className="p-6 space-y-4">
              {/* Universal Priority Choice (Available to Both Lead & Designer) */}
              <div>
                <label className="block text-xs font-medium text-[#525866] mb-1.5">
                  调用优先级（自动兜底回退）
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  {(
                    [
                      {
                        id: 'company_first',
                        title: '公司 Key 优先',
                        desc: '优先使用公司池配额，不足或异常时回退个人 Key',
                        icon: <Building2 className="w-3.5 h-3.5 text-[#2563EB]" />,
                      },
                      {
                        id: 'personal_first',
                        title: '个人 Key 优先',
                        desc: '优先用本人 Key（不占公司额度），未绑时回退公司池',
                        icon: <KeyRound className="w-3.5 h-3.5 text-[#2563EB]" />,
                      },
                    ] as { id: KeyPriority; title: string; desc: string; icon: React.ReactNode }[]
                  ).map((opt) => {
                    const active = getPriority(draftConfig) === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          setDraftConfig({
                            ...draftConfig,
                            keyPriority: opt.id,
                            usePersonalOverride: opt.id === 'personal_first',
                          })
                        }
                        className={`text-left p-3 rounded-md border transition-all cursor-pointer ${
                          active
                            ? 'border-[#2563EB] bg-[#EBF5F4]/60'
                            : 'border-black/[0.08] hover:border-black/20'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#111318]">
                          {opt.icon}
                          {opt.title}
                        </div>
                        <div className="text-[10px] text-[#666D7A] mt-1 leading-relaxed">
                          {opt.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Lead gets 2 tabs (Company | Personal); Designer editing their own custom engine edits full engine + Personal Key; Designer on shared engine sees locked company pool + editable Personal Key / Endpoint / Model ID */}
              {isLead ? (
                <div className="flex items-center gap-4 border-b border-black/[0.07]">
                  <button
                    type="button"
                    onClick={() => {
                      setModalTab('company');
                      setPingState('idle');
                    }}
                    className={`pb-2 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
                      modalTab === 'company'
                        ? 'border-[#2563EB] text-[#111318]'
                        : 'border-transparent text-[#868C98] hover:text-[#111318]'
                    }`}
                  >
                    公司公共配置
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setModalTab('personal');
                      setPingState('idle');
                    }}
                    className={`pb-2 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
                      modalTab === 'personal'
                        ? 'border-[#2563EB] text-[#111318]'
                        : 'border-transparent text-[#868C98] hover:text-[#111318]'
                    }`}
                  >
                    我的个人 Key
                  </button>
                </div>
              ) : activeConfigModel.canManageEngine ? (
                <div className="rounded-md bg-[#EBF5F4]/70 border border-[#2563EB]/15 p-3 flex items-center justify-between text-xs">
                  <span className="font-medium text-[#2563EB] inline-flex items-center gap-1.5">
                    <Settings2 className="w-3.5 h-3.5" /> 个人接入模型 · 可自由修改名称、接口与密钥
                  </span>
                  <span className="text-[11px] text-[#525866]">仅本人可见</span>
                </div>
              ) : (
                <div className="rounded-md bg-[#F7F8FA] border border-black/[0.06] p-3.5 flex items-center justify-between text-xs">
                  <span className="font-medium text-[#111318] inline-flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-[#2563EB]" /> 公司公共池（密钥托管隐藏）
                  </span>
                  <span className="font-mono text-[#2563EB] font-semibold">
                    {draftConfig.apiKey?.trim()
                      ? `配额 ${draftConfig.monthlyQuotaPerUser ?? 200} 次/月`
                      : '公司暂未配置'}
                  </span>
                </div>
              )}

              {/* Tab Content: Company Pool Config (Lead only) */}
              {isLead && modalTab === 'company' ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[#525866] mb-1.5">
                        引擎显示名称（换模型可改名）
                      </label>
                      <input
                        type="text"
                        value={draftMeta.name}
                        onChange={(e) => setDraftMeta({ ...draftMeta, name: e.target.value })}
                        className="w-full px-3 py-2 rounded-md border border-black/[0.1] text-xs focus:outline-none focus:border-[#2563EB]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#525866] mb-1.5">
                        接口协议类型
                      </label>
                      <StudioSelect
                        size="sm"
                        value={draftMeta.protocol}
                        onChange={(v) =>
                          setDraftMeta({ ...draftMeta, protocol: v as ModelProtocol })
                        }
                        options={[
                          { value: 'openai_compat', label: 'OpenAI 兼容（通用/中转）' },
                          { value: 'volcengine', label: '火山方舟（即梦 / 豆包）' },
                          { value: 'liblib', label: 'Liblib OpenAPI（AK/SK）' },
                          { value: 'custom_rest', label: '自定义 REST / ComfyUI' },
                        ]}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#525866] mb-1.5">
                      API Endpoint（接口地址）
                    </label>
                    <input
                      type="url"
                      name="provider_endpoint_url"
                      autoComplete="off"
                      required
                      value={draftConfig.endpoint}
                      onChange={(e) =>
                        setDraftConfig({ ...draftConfig, endpoint: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-md border border-black/[0.1] text-xs font-mono focus:outline-none focus:border-[#2563EB]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#525866] mb-1.5">
                      {activeConfigModel.id === 'liblib'
                        ? '公司 Access Key（AK）'
                        : '公司公共 API Key'}
                    </label>
                    <div className="relative">
                      <input
                        type={showKey ? 'text' : 'password'}
                        name="company_provider_access_key"
                        autoComplete="new-password"
                        value={draftConfig.apiKey}
                        placeholder="留空则不提供公司公共池"
                        onChange={(e) =>
                          setDraftConfig({ ...draftConfig, apiKey: e.target.value })
                        }
                        className="w-full pl-3 pr-9 py-2 rounded-md border border-black/[0.1] text-xs font-mono focus:outline-none focus:border-[#2563EB]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowKey((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#868C98] hover:text-[#111318] cursor-pointer"
                      >
                        {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>

                  {activeConfigModel.id === 'liblib' ? (
                    <>
                      <div>
                        <label className="block text-xs font-medium text-[#525866] mb-1.5">
                          公司 Secret Key（SK）
                        </label>
                        <div className="relative">
                          <input
                            type={showSecret ? 'text' : 'password'}
                            name="company_provider_secret_key"
                            autoComplete="new-password"
                            value={draftConfig.secretKey ?? ''}
                            placeholder="填入 Liblib 控制台的 Secret Key"
                            onChange={(e) =>
                              setDraftConfig({ ...draftConfig, secretKey: e.target.value })
                            }
                            className="w-full pl-3 pr-9 py-2 rounded-md border border-black/[0.1] text-xs font-mono focus:outline-none focus:border-[#2563EB]"
                          />
                          <button
                            type="button"
                            onClick={() => setShowSecret((v) => !v)}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#868C98] hover:text-[#111318] cursor-pointer"
                          >
                            {showSecret ? (
                              <EyeOff className="w-3.5 h-3.5" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-medium text-[#525866] mb-1.5">
                              线稿提取 Workflow ID（选填）
                            </label>
                            <input
                              type="text"
                              name="liblib_lineart_workflow_uuid"
                              autoComplete="off"
                              placeholder="留空自动走官方 Ultra 接口"
                              value={draftConfig.workflowLineartId ?? ''}
                              onChange={(e) =>
                                setDraftConfig({
                                  ...draftConfig,
                                  workflowLineartId: e.target.value,
                                })
                              }
                              className="w-full px-3 py-2 rounded-md border border-black/[0.1] text-xs font-mono focus:outline-none focus:border-[#2563EB]"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-[#525866] mb-1.5">
                              多视角 / 重绘 Workflow ID（选填）
                            </label>
                            <input
                              type="text"
                              name="liblib_deepen_workflow_uuid"
                              autoComplete="off"
                              placeholder="留空自动走官方 Ultra 接口"
                              value={draftConfig.workflowDeepenId ?? ''}
                              onChange={(e) =>
                                setDraftConfig({
                                  ...draftConfig,
                                  workflowDeepenId: e.target.value,
                                })
                              }
                              className="w-full px-3 py-2 rounded-md border border-black/[0.1] text-xs font-mono focus:outline-none focus:border-[#2563EB]"
                            />
                          </div>
                        </div>
                        <p className="text-[11px] text-[#64748B] leading-relaxed">
                          填好 AK 与 SK 即可直接出图：Workflow ID 留空时自动调用 Liblib 官方星流 Star-3 Ultra 接口；仅运行你在 Liblib 搭建的自定义 ComfyUI 工作流时再填 32 位 UUID。
                        </p>
                      </div>
                    </>
                  ) : (
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-[#525866]">
                        模型版本标识（Model ID · 可随时切换）
                      </label>
                      <input
                        type="text"
                        value={draftConfig.modelVersion ?? ''}
                        onChange={(e) =>
                          setDraftConfig({ ...draftConfig, modelVersion: e.target.value })
                        }
                        placeholder="如：gpt-4o / deepseek-chat / doubao-seedream-3-0-t2i-250415"
                        className="w-full px-3 py-2 rounded-md border border-black/[0.1] text-xs font-mono focus:outline-none focus:border-[#2563EB]"
                      />
                      {(QUICK_VERSION_SUGGESTIONS[activeConfigModel.id] || [
                        'gpt-4o-mini',
                        'deepseek-chat',
                        'gemini-2.5-flash',
                        'flux-pro-1.1',
                      ]).length > 0 && (
                        <div className="flex flex-wrap items-center gap-1 pt-0.5">
                          <span className="text-[10px] text-[#86909C]">一键切换：</span>
                          {(
                            QUICK_VERSION_SUGGESTIONS[activeConfigModel.id] || [
                              'gpt-4o-mini',
                              'deepseek-chat',
                              'gemini-2.5-flash',
                              'flux-pro-1.1',
                            ]
                          ).map((ver) => (
                            <button
                              key={ver}
                              type="button"
                              onClick={() => setDraftConfig({ ...draftConfig, modelVersion: ver })}
                              className={`px-2 py-0.5 rounded-md text-[10px] font-mono cursor-pointer transition-colors ${
                                draftConfig.modelVersion === ver
                                  ? 'bg-[#2563EB] text-white'
                                  : 'bg-[#F4F5F7] text-[#4E5969] hover:bg-[#EFF6FF] hover:text-[#2563EB]'
                              }`}
                            >
                              {ver}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="block text-xs font-medium text-[#525866] mb-1.5">
                        单人月度配额（次/月）
                      </label>
                      <input
                        type="number"
                        min={10}
                        max={5000}
                        value={draftConfig.monthlyQuotaPerUser ?? 200}
                        onChange={(e) =>
                          setDraftConfig({
                            ...draftConfig,
                            monthlyQuotaPerUser: Number(e.target.value) || 200,
                          })
                        }
                        className="w-full px-3 py-2 rounded-md border border-black/[0.1] text-xs font-mono focus:outline-none focus:border-[#2563EB]"
                      />
                    </div>
                    <div className="flex items-end pb-1.5">
                      <label className="flex items-center gap-2 text-xs text-[#525866] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={draftConfig.disableTraining}
                          onChange={(e) =>
                            setDraftConfig({ ...draftConfig, disableTraining: e.target.checked })
                          }
                          className="accent-[#2563EB] w-3.5 h-3.5"
                        />
                        <span>关闭第三方模型训练留存</span>
                      </label>
                    </div>
                  </div>
                </div>
              ) : (
                /* Tab Content: Personal Key & Endpoint Config (Designer own custom engine OR Personal BYOK override) */
                <div className="space-y-4">
                  {!isLead && activeConfigModel.canManageEngine && (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-[#525866] mb-1.5">
                            引擎显示名称
                          </label>
                          <input
                            type="text"
                            value={draftMeta.name}
                            onChange={(e) => setDraftMeta({ ...draftMeta, name: e.target.value })}
                            className="w-full px-3 py-2 rounded-md border border-black/[0.1] text-xs focus:outline-none focus:border-[#2563EB]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-[#525866] mb-1.5">
                            接口协议类型
                          </label>
                          <StudioSelect
                            size="sm"
                            value={draftMeta.protocol}
                            onChange={(v) =>
                              setDraftMeta({ ...draftMeta, protocol: v as ModelProtocol })
                            }
                            options={[
                              { value: 'openai_compat', label: 'OpenAI 兼容（通用/中转）' },
                              { value: 'volcengine', label: '火山方舟（即梦 / 豆包）' },
                              { value: 'liblib', label: 'Liblib OpenAPI（AK/SK）' },
                              { value: 'custom_rest', label: '自定义 REST / ComfyUI' },
                            ]}
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-[#525866] mb-1.5">
                          API Endpoint（接口地址）
                        </label>
                        <input
                          type="url"
                          required
                          value={draftConfig.endpoint}
                          onChange={(e) =>
                            setDraftConfig({ ...draftConfig, endpoint: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-md border border-black/[0.1] text-xs font-mono focus:outline-none focus:border-[#2563EB]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-[#525866] mb-1.5">
                          模型版本标识（Model ID · 可随时切换）
                        </label>
                        <input
                          type="text"
                          value={draftConfig.modelVersion ?? ''}
                          onChange={(e) =>
                            setDraftConfig({ ...draftConfig, modelVersion: e.target.value })
                          }
                          placeholder="如：gpt-6.3-astra / deepseek-v4-pro / flux-2-pro"
                          className="w-full px-3 py-2 rounded-md border border-black/[0.1] text-xs font-mono focus:outline-none focus:border-[#2563EB]"
                        />
                      </div>
                    </>
                  )}

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-medium text-[#525866]">
                        {activeConfigModel.id === 'liblib'
                          ? `${currentDesignerName}的个人 Access Key（AK）`
                          : `${currentDesignerName}的个人 API Key`}
                      </label>
                      {draftConfig.personalApiKey && (
                        <button
                          type="button"
                          onClick={() => {
                            setDraftConfig({
                              ...draftConfig,
                              personalApiKey: '',
                              personalSecretKey: '',
                              personalWorkflowId: '',
                            });
                            setPingState('idle');
                          }}
                          className="inline-flex items-center gap-1 text-[11px] text-[#B91C1C] hover:underline cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" /> 清空解绑
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        type={showKey ? 'text' : 'password'}
                        name="personal_provider_access_key"
                        autoComplete="new-password"
                        value={draftConfig.personalApiKey ?? ''}
                        placeholder="粘贴你自己的 API Key（仅本人可用，其他成员不可见）"
                        onChange={(e) =>
                          setDraftConfig({
                            ...draftConfig,
                            personalApiKey: e.target.value,
                          })
                        }
                        className="w-full pl-3 pr-9 py-2 rounded-md border border-black/[0.1] text-xs font-mono focus:outline-none focus:border-[#2563EB]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowKey((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#868C98] hover:text-[#111318] cursor-pointer"
                      >
                        {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>

                  {(!activeConfigModel.canManageEngine || isLead) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-[#525866] mb-1.5">
                          个人接口地址（Endpoint，选填）
                        </label>
                        <input
                          type="url"
                          value={draftConfig.personalEndpoint ?? ''}
                          placeholder={`留空沿用默认 (${draftConfig.endpoint.slice(0, 26)}...)`}
                          onChange={(e) =>
                            setDraftConfig({ ...draftConfig, personalEndpoint: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-md border border-black/[0.1] text-xs font-mono focus:outline-none focus:border-[#2563EB]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#525866] mb-1.5">
                          个人模型版本（Model ID，选填）
                        </label>
                        <input
                          type="text"
                          value={draftConfig.personalModelVersion ?? ''}
                          placeholder={`留空沿用 ${draftConfig.modelVersion || '默认版本'}`}
                          onChange={(e) =>
                            setDraftConfig({ ...draftConfig, personalModelVersion: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-md border border-black/[0.1] text-xs font-mono focus:outline-none focus:border-[#2563EB]"
                        />
                      </div>
                    </div>
                  )}

                  {(!activeConfigModel.canManageEngine || isLead) &&
                    (QUICK_VERSION_SUGGESTIONS[activeConfigModel.id] || []).length > 0 && (
                      <div className="flex flex-wrap items-center gap-1 -mt-1">
                        <span className="text-[10px] text-[#86909C]">快捷选模型：</span>
                        {(QUICK_VERSION_SUGGESTIONS[activeConfigModel.id] || []).map((ver) => (
                          <button
                            key={ver}
                            type="button"
                            onClick={() =>
                              setDraftConfig({ ...draftConfig, personalModelVersion: ver })
                            }
                            className={`px-2 py-0.5 rounded-md text-[10px] font-mono cursor-pointer transition-colors ${
                              draftConfig.personalModelVersion === ver
                                ? 'bg-[#2563EB] text-white'
                                : 'bg-[#F4F5F7] text-[#4E5969] hover:bg-[#EFF6FF] hover:text-[#2563EB]'
                            }`}
                          >
                            {ver}
                          </button>
                        ))}
                      </div>
                    )}

                  {activeConfigModel.id === 'liblib' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-[#525866] mb-1.5">
                          个人 Secret Key（SK）
                        </label>
                        <input
                          type={showSecret ? 'text' : 'password'}
                          name="personal_provider_secret_key"
                          autoComplete="new-password"
                          value={draftConfig.personalSecretKey ?? ''}
                          placeholder="填写个人 SK（选填）"
                          onChange={(e) =>
                            setDraftConfig({ ...draftConfig, personalSecretKey: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-md border border-black/[0.1] text-xs font-mono focus:outline-none focus:border-[#2563EB]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#525866] mb-1.5">
                          个人常用 Workflow ID（选填）
                        </label>
                        <input
                          type="text"
                          name="personal_liblib_workflow_uuid"
                          autoComplete="off"
                          value={draftConfig.personalWorkflowId ?? ''}
                          placeholder="留空则沿用公司标准工作流"
                          onChange={(e) =>
                            setDraftConfig({ ...draftConfig, personalWorkflowId: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-md border border-black/[0.1] text-xs font-mono focus:outline-none focus:border-[#2563EB]"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Connectivity Check Result Banner */}
              {pingState !== 'idle' && (
                <div
                  className={`p-3 rounded-md text-xs flex items-center gap-2 ${
                    pingState === 'testing'
                      ? 'bg-[#F5F6F8] text-[#525866]'
                      : pingState === 'ok'
                        ? 'bg-[#EBF5F4] text-[#2563EB]'
                        : 'bg-[#FEF2F2] text-[#B91C1C]'
                  }`}
                >
                  {pingState === 'testing' && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
                  {pingState === 'ok' && <CheckCircle2 className="w-4 h-4 shrink-0" />}
                  {pingState === 'fail' && <AlertCircle className="w-4 h-4 shrink-0" />}
                  <span>{pingMessage}</span>
                </div>
              )}

              {/* Footer Actions */}
              <div className="flex items-center justify-between gap-3 pt-3 border-t border-black/[0.06]">
                <button
                  type="button"
                  disabled={pingState === 'testing'}
                  onClick={handleConnectivityTest}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-[#2563EB]/40 bg-[#EBF5F4]/60 hover:bg-[#EBF5F4] text-[#2563EB] text-xs font-medium cursor-pointer transition-colors disabled:opacity-60"
                >
                  <Wifi className="w-3.5 h-3.5" />
                  {pingState === 'testing' ? '检测中...' : '连通性检测'}
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfigModelId(null)}
                    className="px-3.5 py-2 rounded-md border border-black/[0.1] text-xs text-[#525866] hover:bg-[#F5F6F8] cursor-pointer"
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-md bg-[#2563EB] hover:bg-[#0B4A47] text-white text-xs font-medium cursor-pointer transition-colors"
                  >
                    保存配置
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Custom Model Engine Modal (1-Click Provider Templates + Custom OpenAI Compat) */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[3px] flex items-center justify-center p-4"
          onClick={() => setShowAddModal(false)}
        >
          <div
            className="bg-white rounded-lg border border-black/[0.08] w-full max-w-xl max-h-[90vh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-black/[0.06] flex items-center justify-between sticky top-0 bg-white z-10">
              <div>
                <h3 className="text-sm font-semibold text-[#111318]">新增 / 接入第三方 AI 模型</h3>
                <p className="text-[11px] text-[#86909C] mt-0.5">
                  {isLead
                    ? '点选常用模板自动填充接口，接入后自动出现在团队工作台引擎列表与环节路由中'
                    : '点选常用模板或填入任意兼容中转站，接入后自动出现在你的工作台引擎列表中，个人 Key 独立加密存储'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1.5 rounded-lg hover:bg-[#F5F6F8] text-[#868C98] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateCustomModel} autoComplete="off" className="p-6 space-y-4">
              <div className="space-y-1.5">
                <div className="text-xs font-medium text-[#525866]">1. 快捷厂商模板（点击一键填入）</div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {NEW_MODEL_TEMPLATES.map((tpl) => {
                    const active = newModelForm.name === tpl.name;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() =>
                          setNewModelForm((prev) => ({
                            ...prev,
                            id: tpl.id,
                            name: tpl.name,
                            shortName: tpl.shortName,
                            monogram: tpl.monogram,
                            accentColor: tpl.accentColor,
                            protocol: tpl.protocol,
                            endpoint: tpl.endpoint,
                            modelVersion: tpl.modelVersion,
                            tagline: tpl.tagline,
                          }))
                        }
                        className={`flex items-center gap-2 p-2.5 rounded-md border text-left cursor-pointer transition-all ${
                          active
                            ? 'border-[#2563EB] bg-[#EFF6FF] text-[#2563EB]'
                            : 'border-black/[0.08] bg-[#F7F8FA] text-[#1D2129] hover:border-[#2563EB]/40'
                        }`}
                      >
                        <span className="w-7 h-7 rounded-lg bg-white border border-black/[0.06] flex items-center justify-center shrink-0">
                          <ModelBrandIcon providerId={tpl.id} label={tpl.name} endpoint={tpl.endpoint} size={18} />
                        </span>
                        <span className="text-xs font-semibold truncate">{tpl.shortName}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#525866] mb-1">引擎名称 *</label>
                  <input
                    type="text"
                    required
                    value={newModelForm.name}
                    onChange={(e) =>
                      setNewModelForm({
                        ...newModelForm,
                        name: e.target.value,
                        shortName: e.target.value.slice(0, 10),
                      })
                    }
                    placeholder="如：DeepSeek / 通义万相 / 私有中转"
                    className="w-full px-3 py-2 rounded-md border border-black/[0.1] text-xs focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#525866] mb-1">接口协议</label>
                  <StudioSelect
                    size="sm"
                    value={newModelForm.protocol}
                    onChange={(v) =>
                      setNewModelForm({ ...newModelForm, protocol: v as ModelProtocol })
                    }
                    options={[
                      { value: 'openai_compat', label: 'OpenAI 兼容（通用/中转）' },
                      { value: 'volcengine', label: '火山方舟（即梦 / 豆包）' },
                      { value: 'liblib', label: 'Liblib OpenAPI' },
                      { value: 'custom_rest', label: '自定义 REST / ComfyUI' },
                    ]}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#525866] mb-1">
                  API Base URL 或完整接口地址 *（支持直接填如 https://api.xxx.com/v1）
                </label>
                <input
                  type="url"
                  required
                  value={newModelForm.endpoint}
                  onChange={(e) => setNewModelForm({ ...newModelForm, endpoint: e.target.value })}
                  className="w-full px-3 py-2 rounded-md border border-black/[0.1] text-xs font-mono focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#525866] mb-1">
                    模型版本标识（Model ID）
                  </label>
                  <input
                    type="text"
                    value={newModelForm.modelVersion}
                    onChange={(e) =>
                      setNewModelForm({ ...newModelForm, modelVersion: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-md border border-black/[0.1] text-xs font-mono focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#525866] mb-1">
                    {isLead ? '公司公共 API Key（可选，随时可补）' : '个人 API Key（可选，仅本人加密保存）'}
                  </label>
                  <input
                    type="password"
                    name="new_custom_model_api_key"
                    autoComplete="new-password"
                    value={newModelForm.companyApiKey}
                    onChange={(e) =>
                      setNewModelForm({ ...newModelForm, companyApiKey: e.target.value })
                    }
                    placeholder="sk-..."
                    className="w-full px-3 py-2 rounded-md border border-black/[0.1] text-xs font-mono focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#525866] mb-1">擅长场景说明</label>
                <input
                  type="text"
                  value={newModelForm.tagline}
                  onChange={(e) => setNewModelForm({ ...newModelForm, tagline: e.target.value })}
                  className="w-full px-3 py-2 rounded-md border border-black/[0.1] text-xs focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-black/[0.06]">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-3.5 py-2 rounded-md border border-black/[0.1] text-xs text-[#525866] hover:bg-[#F5F6F8] cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={addingModel}
                  className="studio-btn-primary px-4 py-2 rounded-md text-xs font-medium cursor-pointer disabled:opacity-60"
                >
                  {addingModel ? '正在接入...' : '确认添加并启用'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
