import type {
  AIModelConfig,
  ConceptVariant,
  DesignTask,
  KnowledgeAsset,
  ModelId,
  PilotDesigner,
} from './types';

const TOKEN_KEY = 'boyun_auth_token_v2';

export function getAuthToken(): string {
  try {
    return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setAuthToken(token: string, remember: boolean) {
  try {
    localStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(TOKEN_KEY);
    if (!token) return;
    if (remember) {
      localStorage.setItem(TOKEN_KEY, token);
    } else {
      sessionStorage.setItem(TOKEN_KEY, token);
    }
  } catch {
    // ignore storage errors
  }
}

export function clearAuthToken() {
  setAuthToken('', false);
}

async function apiFetch<T = unknown>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (!(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && !url.includes('/api/auth/login')) {
      clearAuthToken();
    }
    throw new Error(data?.error || `请求失败（HTTP ${res.status}）`);
  }
  return data as T;
}

export interface AiCallLogRecord {
  id: string;
  user_id: string;
  user_name: string;
  task_id: string;
  task_title: string;
  action: string;
  model_id: ModelId;
  key_source: string;
  execution_mode: string;
  status: string;
  latency_ms: number;
  prompt_summary: string;
  result_url: string;
  error_message: string;
  created_at: string;
}

export interface RuntimeMetrics {
  totalCalls7d: number;
  successRate: number;
  avgLatencyMs: number;
  uploadCount: number;
  storageLabel: string;
  configuredCompanyKeys: number;
  activeConcurrency?: number;
  peakConcurrency?: number;
  estimatedComputePoints7d?: number;
}

export interface AvailableModelOption {
  providerId: ModelId;
  providerName: string;
  monogram: string;
  accentColor: string;
  modelVersion: string;
  label: string;
  tier: string;
  hasKey: boolean;
  keySource: string;
  isLive: boolean;
  isNew: boolean;
}

export interface AvailableModelGroup {
  providerId: ModelId;
  providerName: string;
  hasKey: boolean;
  liveCount: number;
  items: AvailableModelOption[];
}

export interface BootstrapResponse {
  user: PilotDesigner;
  groups: string[];
  employees: PilotDesigner[];
  tasks: DesignTask[];
  knowledge: KnowledgeAsset[];
  totalKnowledgeCount: number;
  pendingCount?: number;
  models: AIModelConfig[];
  routingRules?: import('./types').StageRoutingRule[];
  callLogs: AiCallLogRecord[];
  metrics?: RuntimeMetrics;
}

export const api = {
  // Auth
  getCaptcha: () =>
    apiFetch<{ captchaId: string; svgDataUrl: string }>('/api/auth/captcha'),

  login: (payload: {
    email: string;
    password: string;
    captchaId: string;
    captchaCode: string;
    remember: boolean;
  }) =>
    apiFetch<{ token: string; user: PilotDesigner }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  logout: () => apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  changePassword: (oldPassword: string, newPassword: string) =>
    apiFetch<{ ok: boolean }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ oldPassword, newPassword }),
    }),

  bootstrap: () => apiFetch<BootstrapResponse>('/api/bootstrap'),

  // Real file uploads
  uploadFile: async (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return apiFetch<{ url: string; filename: string; size: number }>('/api/uploads', {
      method: 'POST',
      body: form,
    });
  },

  uploadDataUrl: (dataUrl: string, prefix = 'img') =>
    apiFetch<{ url: string; filename: string }>('/api/uploads', {
      method: 'POST',
      body: JSON.stringify({ dataUrl, prefix }),
    }),

  uploadLineartSvg: (svgString: string, prefix = 'lineart') =>
    apiFetch<{ url: string; filename: string }>('/api/uploads/svg', {
      method: 'POST',
      body: JSON.stringify({ svgString, prefix }),
    }),

  // Tasks
  createTask: (task: DesignTask) =>
    apiFetch<{ task: DesignTask }>('/api/tasks', {
      method: 'POST',
      body: JSON.stringify(task),
    }),

  updateTask: (task: DesignTask) =>
    apiFetch<{ task: DesignTask }>(`/api/tasks/${encodeURIComponent(task.id)}`, {
      method: 'PUT',
      body: JSON.stringify(task),
    }),

  reassignTask: (taskId: string, assigneeIds: string[]) =>
    apiFetch<{ task: DesignTask }>(`/api/tasks/${encodeURIComponent(taskId)}/reassign`, {
      method: 'POST',
      body: JSON.stringify({ assigneeIds, assigneeId: assigneeIds[0] }),
    }),

  deleteTask: (taskId: string) =>
    apiFetch<{ ok: boolean; softDeleted?: boolean }>(`/api/tasks/${encodeURIComponent(taskId)}`, {
      method: 'DELETE',
    }),

  getTrashedTasks: () =>
    apiFetch<{
      trashed: {
        id: string;
        title: string;
        code: string;
        museum: string;
        category: string;
        deletedAt: string;
        deletedBy: string;
        task: DesignTask;
      }[];
    }>('/api/tasks/trash'),

  restoreTask: (taskId: string) =>
    apiFetch<{ task: DesignTask }>(`/api/tasks/${encodeURIComponent(taskId)}/restore`, {
      method: 'POST',
    }),

  permanentDeleteTask: (taskId: string) =>
    apiFetch<{ ok: boolean }>(`/api/tasks/${encodeURIComponent(taskId)}/permanent`, {
      method: 'DELETE',
    }),

  getTaskCanvas: (taskId: string, opts?: { since?: number; activeNodeId?: string }) => {
    const sp = new URLSearchParams();
    if (opts?.since && opts.since > 0) sp.set('since', String(opts.since));
    if (opts?.activeNodeId) sp.set('activeNodeId', opts.activeNodeId);
    const qs = sp.toString();
    return apiFetch<{
      unchanged?: boolean;
      graph: {
        nodes: unknown[];
        edges: unknown[];
        stageSections?: unknown[];
        savedAt?: number;
        updatedBy?: string;
      } | null;
      updatedAt: number;
      updatedBy?: string;
      collaborators?: import('./types').CanvasCollaborator[];
    }>(`/api/tasks/${encodeURIComponent(taskId)}/canvas${qs ? `?${qs}` : ''}`);
  },

  saveTaskCanvas: (
    taskId: string,
    payload: {
      nodes: unknown[];
      edges: unknown[];
      stageSections?: unknown[];
      tombstones?: Record<string, number>;
      activeNodeId?: string;
      savedAt: number;
    }
  ) =>
    apiFetch<{
      ok: boolean;
      savedAt: number;
      mergedFromOthers?: boolean;
      graph?: {
        nodes: unknown[];
        edges: unknown[];
        stageSections?: unknown[];
        savedAt?: number;
        updatedBy?: string;
      };
      collaborators?: import('./types').CanvasCollaborator[];
    }>(`/api/tasks/${encodeURIComponent(taskId)}/canvas`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  updateCanvasPresence: (
    taskId: string,
    payload: {
      cursorX?: number;
      cursorY?: number;
      activeNodeId?: string;
      activity?: 'idle' | 'moving' | 'dragging';
    }
  ) =>
    apiFetch<{
      ok: boolean;
      collaborators: import('./types').CanvasCollaborator[];
    }>(`/api/tasks/${encodeURIComponent(taskId)}/presence`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  leaveCanvasPresence: (taskId: string) =>
    apiFetch<{ ok: boolean }>(`/api/tasks/${encodeURIComponent(taskId)}/presence`, {
      method: 'DELETE',
      keepalive: true,
    }),

  getCanvasStreamUrl: (taskId: string) =>
    `/api/tasks/${encodeURIComponent(taskId)}/canvas/stream`,

  // Notifications, Deadlined Annotations & Designer-to-Lead Reverse Feedback
  getNotifications: () =>
    apiFetch<{
      inbox: import('./types').WorkspaceNotification[];
      sent: import('./types').WorkspaceNotification[];
      unreadCount: number;
    }>('/api/notifications'),

  createNotification: (payload: {
    taskId: string;
    taskTitle?: string;
    kind: import('./types').NotificationKind;
    category?: string;
    content: string;
    dueAt?: string;
    priority?: '高' | '普通';
    nodeId?: string;
    pinId?: string;
    recipientIds?: string[];
  }) =>
    apiFetch<{
      ok: boolean;
      created: import('./types').WorkspaceNotification[];
      recipientCount: number;
    }>('/api/notifications', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  markNotificationRead: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/notifications/${encodeURIComponent(id)}/read`, {
      method: 'PATCH',
    }),

  markAllNotificationsRead: () =>
    apiFetch<{ ok: boolean }>('/api/notifications/read-all', {
      method: 'POST',
    }),

  replyNotification: (id: string, payload: { replyText: string; resolve?: boolean }) =>
    apiFetch<{ ok: boolean; notification: import('./types').WorkspaceNotification }>(
      `/api/notifications/${encodeURIComponent(id)}/reply`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  getNotificationStreamUrl: () => '/api/notifications/stream',

  getTaskSnapshots: (taskId: string) =>
    apiFetch<{
      snapshots: {
        id: number;
        operatorName: string;
        actionLabel: string;
        rev: number;
        hasCanvasGraph?: boolean;
        createdAt: string;
      }[];
    }>(`/api/tasks/${encodeURIComponent(taskId)}/snapshots`),

  createTaskSnapshot: (
    taskId: string,
    actionLabel: string,
    canvasGraph?: { nodes: unknown[]; edges: unknown[]; stageSections?: unknown[]; savedAt: number }
  ) =>
    apiFetch<{ ok: boolean }>(`/api/tasks/${encodeURIComponent(taskId)}/snapshots`, {
      method: 'POST',
      body: JSON.stringify({ actionLabel, canvasGraph }),
    }),

  rollbackTaskSnapshot: (taskId: string, snapId: number) =>
    apiFetch<{
      task: DesignTask;
      canvasGraph?: { nodes: unknown[]; edges: unknown[]; stageSections?: unknown[]; savedAt?: number } | null;
      canvasUpdatedAt?: number;
    }>(`/api/tasks/${encodeURIComponent(taskId)}/snapshots/${snapId}/rollback`, { method: 'POST' }),

  clearSampleData: () =>
    apiFetch<{ ok: boolean }>('/api/admin/clear-samples', {
      method: 'POST',
    }),

  // Knowledge
  searchKnowledge: (params?: {
    q?: string;
    type?: string;
    museum?: string;
    category?: string;
    dynasty?: string;
    scope?: string;
    tag?: string;
    review?: string;
  }) => {
    const sp = new URLSearchParams();
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        if (v && v !== 'all') sp.set(k, v);
      }
    }
    const qs = sp.toString();
    return apiFetch<{ assets: KnowledgeAsset[]; totalCount: number; matchedCount: number; pendingCount?: number }>(
      `/api/knowledge${qs ? `?${qs}` : ''}`
    );
  },

  createKnowledge: (asset: KnowledgeAsset) =>
    apiFetch<{ asset: KnowledgeAsset; notice?: string }>('/api/knowledge', {
      method: 'POST',
      body: JSON.stringify(asset),
    }),

  updateKnowledge: (asset: KnowledgeAsset) =>
    apiFetch<{ asset: KnowledgeAsset; notice?: string }>(`/api/knowledge/${encodeURIComponent(asset.id)}`, {
      method: 'PUT',
      body: JSON.stringify(asset),
    }),

  approveKnowledge: (id: string) =>
    apiFetch<{ asset: KnowledgeAsset; pendingCount?: number }>(`/api/knowledge/${encodeURIComponent(id)}/approve`, {
      method: 'POST',
    }),

  reuseKnowledge: (id: string) =>
    apiFetch<{ asset: KnowledgeAsset }>(`/api/knowledge/${encodeURIComponent(id)}/reuse`, {
      method: 'POST',
    }),

  deleteKnowledge: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/knowledge/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  searchExternalMuseums: (q: string) =>
    apiFetch<{
      items: {
        id: string;
        title: string;
        museum: string;
        dynasty: string;
        category: string;
        medium: string;
        image: string;
        sourceUrl: string;
        sourceLabel: string;
        license: string;
      }[];
      translatedQuery: string;
      warning?: string;
      portals: { name: string; url: string; region: string; note: string }[];
    }>(`/api/knowledge/external-search?q=${encodeURIComponent(q)}`),

  importExternalMuseumImage: (imageUrl: string) =>
    apiFetch<{ url: string }>('/api/knowledge/import-external-image', {
      method: 'POST',
      body: JSON.stringify({ imageUrl }),
    }),

  // Employees & Groups
  createEmployee: (emp: PilotDesigner) =>
    apiFetch<{ employee: PilotDesigner }>('/api/employees', {
      method: 'POST',
      body: JSON.stringify(emp),
    }),

  updateEmployee: (emp: PilotDesigner) =>
    apiFetch<{ employee: PilotDesigner }>(`/api/employees/${encodeURIComponent(emp.id)}`, {
      method: 'PUT',
      body: JSON.stringify(emp),
    }),

  resetEmployeePassword: (id: string, newPassword: string) =>
    apiFetch<{ ok: boolean }>(`/api/employees/${encodeURIComponent(id)}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ newPassword }),
    }),

  toggleEmployeeStatus: (id: string) =>
    apiFetch<{ employee: PilotDesigner }>(`/api/employees/${encodeURIComponent(id)}/toggle-status`, {
      method: 'POST',
    }),

  deleteEmployee: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/employees/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  addGroup: (name: string) =>
    apiFetch<{ groups: string[] }>('/api/groups', {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),

  renameGroup: (oldName: string, newName: string) =>
    apiFetch<{ groups: string[] }>(`/api/groups/${encodeURIComponent(oldName)}`, {
      method: 'PUT',
      body: JSON.stringify({ newName }),
    }),

  deleteGroup: (name: string) =>
    apiFetch<{ groups: string[] }>(`/api/groups/${encodeURIComponent(name)}`, {
      method: 'DELETE',
    }),

  // Models & AES-256 Key Vault
  getModels: () =>
    apiFetch<{
      models: AIModelConfig[];
      routingRules?: import('./types').StageRoutingRule[];
      callLogs: AiCallLogRecord[];
      metrics?: RuntimeMetrics;
    }>('/api/models'),

  getAvailableModels: () =>
    apiFetch<{ groups: AvailableModelGroup[]; items: AvailableModelOption[] }>(
      '/api/models/available'
    ),

  createModel: (payload: {
    id?: string;
    name: string;
    shortName?: string;
    monogram?: string;
    tagline: string;
    accentColor?: string;
    protocol?: 'openai_compat' | 'volcengine' | 'liblib' | 'custom_rest';
    endpoint: string;
    modelVersion?: string;
    companyApiKey?: string;
    companySecretKey?: string;
    personalApiKey?: string;
    personalSecretKey?: string;
    monthlyQuotaPerUser?: number;
    bestFor?: string[];
  }) =>
    apiFetch<{ models: AIModelConfig[]; created: AIModelConfig }>('/api/models', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteModel: (id: ModelId) =>
    apiFetch<{ models: AIModelConfig[] }>(`/api/models/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  saveStageRouting: (rules: import('./types').StageRoutingRule[]) =>
    apiFetch<{ routingRules: import('./types').StageRoutingRule[] }>('/api/models/routing', {
      method: 'PUT',
      body: JSON.stringify({ rules }),
    }),

  toggleModel: (id: ModelId) =>
    apiFetch<{ models: AIModelConfig[] }>(`/api/models/${encodeURIComponent(id)}/toggle`, {
      method: 'PATCH',
    }),

  saveModelConfig: (
    id: ModelId,
    cfg: {
      name?: string;
      shortName?: string;
      tagline?: string;
      monogram?: string;
      accentColor?: string;
      protocol?: 'openai_compat' | 'volcengine' | 'liblib' | 'custom_rest';
      endpoint?: string;
      companyApiKey?: string;
      companySecretKey?: string;
      personalApiKey?: string;
      personalSecretKey?: string;
      personalWorkflowId?: string;
      personalEndpoint?: string;
      personalModelVersion?: string;
      keyPriority?: 'company_first' | 'personal_first';
      modelVersion?: string;
      workflowLineartId?: string;
      workflowDeepenId?: string;
      monthlyQuotaPerUser?: number;
      timeoutSec?: number;
      disableTraining?: boolean;
      lastTestedAt?: string;
      lastLatencyMs?: number;
    }
  ) =>
    apiFetch<{ models: AIModelConfig[] }>(`/api/models/${encodeURIComponent(id)}/config`, {
      method: 'PUT',
      body: JSON.stringify(cfg),
    }),

  testModelConnection: (
    id: ModelId,
    payload: { endpoint?: string; apiKey?: string; secretKey?: string; modelVersion?: string }
  ) =>
    apiFetch<{ ok: boolean; latencyMs: number; message: string }>(
      `/api/models/${encodeURIComponent(id)}/test`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  // Real AI Gateway Execution
  aiAnalyzeArtifact: (payload: { imageUrl?: string; imageDataUrl?: string; filename?: string }) =>
    apiFetch<{
      ok: boolean;
      analysis: {
        artifactName?: string;
        dynasty?: string;
        museum?: string;
        title?: string;
        category?: string;
        materials?: string;
        constraints?: string;
        brief?: string;
        imagePrompt?: string;
        colorPalette?: { name: string; hex: string }[];
      };
      modelUsed: string;
      latencyMs: number;
    }>('/api/ai/analyze-artifact', { method: 'POST', body: JSON.stringify(payload) }),

  aiOrchestrate: (payload: {
    taskId?: string;
    taskTitle?: string;
    museum?: string;
    artifactName?: string;
    dynasty?: string;
    category?: string;
    materials?: string[];
    constraints?: string;
    colorPalette?: { name: string; hex: string }[];
    immutableElements?: string[];
    activeImageUrl?: string;
    activeTabTitle?: string;
    hasMasterImage?: boolean;
    selectedPartName?: string;
    knowledgeRefTitle?: string;
    knowledgeRefPrompt?: string;
    workflowStepIndex?: number | null;
    messages: { role: 'user' | 'assistant'; content: string }[];
    modelId?: ModelId;
    modelVersion?: string;
  }) =>
    apiFetch<{
      executionMode: string;
      modelUsed?: string;
      decision: {
        action:
          | 'chat'
          | 'detect_parts'
          | 'lineart'
          | 'concept'
          | 'ab_compare'
          | 'multiview'
          | 'exploded'
          | 'packaging'
          | 'batch_suite'
          | 'inpaint'
          | 'review'
          | 'proofing';
        reply: string;
        thought: string[];
        imagePrompt?: string;
        keepPrompt?: string;
        referenceRole?: 'artifact' | 'master' | 'active' | 'knowledge_ref';
        segmentHint?: string;
      } | null;
      errorMessage?: string;
      latencyMs?: number;
    }>('/api/ai/orchestrate', { method: 'POST', body: JSON.stringify(payload) }),

  aiDetectParts: (payload: {
    taskId?: string;
    imageUrl: string;
    instruction?: string;
    clickPoint?: { x: number; y: number } | null;
    regionBox?: { x: number; y: number; w: number; h: number };
    modelId?: ModelId;
    modelVersion?: string;
  }) =>
    apiFetch<{
      ok: boolean;
      parts: {
        id: string;
        name: string;
        kind: 'object' | 'detail';
        box: { x: number; y: number; w: number; h: number };
      }[];
      clickedPart?: {
        id: string;
        name: string;
        kind: 'object' | 'detail';
        box: { x: number; y: number; w: number; h: number };
      } | null;
      modelUsed?: string;
      latencyMs: number;
    }>('/api/ai/detect-parts', { method: 'POST', body: JSON.stringify(payload) }),

  aiArtifactDna: (payload: {
    taskId?: string;
    imageUrl: string;
    artifactName?: string;
    museum?: string;
    modelId?: ModelId;
    modelVersion?: string;
  }) =>
    apiFetch<{
      ok: boolean;
      dna: {
        artifactName: string;
        dynasty: string;
        silhouette: string;
        culturalStory: string;
        motifs: string[];
        colorPalette: { name: string; hex: string }[];
        proposals: {
          id: string;
          name: string;
          category: string;
          material: string;
          hook: string;
          imagePrompt: string;
        }[];
      };
      modelUsed?: string;
      latencyMs: number;
    }>('/api/ai/artifact-dna', { method: 'POST', body: JSON.stringify(payload) }),

  aiCulturalNarrative: (payload: {
    taskId?: string;
    mode: 'pitch' | 'proofing';
    imageUrl?: string;
    taskTitle?: string;
    museum?: string;
    artifactName?: string;
    dynasty?: string;
    materials?: string;
    selectedCardTitles?: string[];
    customDimensions?: string;
    modelId?: ModelId;
    modelVersion?: string;
  }) =>
    apiFetch<{
      ok: boolean;
      payload: Record<string, unknown>;
      modelUsed?: string;
      latencyMs: number;
    }>('/api/ai/cultural-narrative', { method: 'POST', body: JSON.stringify(payload) }),

  aiChat: (payload: {
    taskId?: string;
    taskTitle?: string;
    museum?: string;
    artifactName?: string;
    dynasty?: string;
    category?: string;
    modelId?: ModelId;
    modelVersion?: string;
    systemInstruction?: string;
    messages: { role: 'user' | 'assistant'; content: string }[];
  }) =>
    apiFetch<{
      reply: string;
      reasoning?: string;
      executionMode: string;
      keySource: string;
      latencyMs: number;
      errorMessage?: string;
    }>('/api/ai/chat', { method: 'POST', body: JSON.stringify(payload) }),

  aiGenerate: (payload: {
    taskId: string;
    modelId: ModelId;
    modelVersion?: string;
    prompt: string;
    negativePrompt?: string;
    aspectRatio?: string;
    styleTag?: string;
    fallbackImage?: string;
    referenceImageUrl?: string;
    styleRefImageUrl?: string;
    extraRefImageUrls?: string[];
    seed?: number | null;
    refWeight?: number | null;
    immutableElements?: string[];
  }) =>
    apiFetch<{
      variant: ConceptVariant | null;
      task: DesignTask | null;
      executionMode: string;
      referenceConditioned?: boolean;
      modelUsed?: string;
      seed?: number;
      seedSupported?: boolean;
      refWeight?: number | null;
      immutableElements?: string[];
      keySource: string;
      latencyMs: number;
      notice: string;
      errorMessage?: string;
    }>('/api/ai/generate', { method: 'POST', body: JSON.stringify(payload) }),

  aiInpaint: (payload: {
    taskId: string;
    modelId: ModelId;
    modelVersion?: string;
    sourceImageUrl: string;
    maskDataUrl?: string;
    localCompositeDataUrl?: string;
    prompt: string;
    keepPrompt?: string;
    glazeName?: string;
  }) =>
    apiFetch<{
      resultUrl: string;
      task: DesignTask | null;
      executionMode: string;
      modelUsed?: string;
      keySource: string;
      latencyMs: number;
      notice: string;
      errorMessage?: string;
    }>('/api/ai/inpaint', { method: 'POST', body: JSON.stringify(payload) }),

  aiLineart: (payload: {
    taskId: string;
    modelId?: ModelId;
    modelVersion?: string;
    sourceImageUrl?: string;
    style: string;
    denoise: number;
    prompt?: string;
    localLineartDataUrl?: string;
  }) =>
    apiFetch<{
      resultUrl: string;
      task: DesignTask | null;
      executionMode: string;
      modelUsed?: string;
      latencyMs: number;
      notice?: string;
      errorMessage?: string;
    }>('/api/ai/lineart', { method: 'POST', body: JSON.stringify(payload) }),

  aiVideo: (payload: {
    taskId?: string;
    modelId?: ModelId;
    modelVersion?: string;
    prompt: string;
    imageUrl?: string;
    durationSec?: number;
    ratio?: string;
    dedupKey?: string;
  }) =>
    apiFetch<{
      ok: boolean;
      status?: 'queued' | 'processing' | 'succeeded' | 'failed';
      taskId?: string;
      videoUrl?: string;
      modelUsed?: string;
    }>('/api/ai/video', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  aiVideoStatus: (upstreamTaskId: string) =>
    apiFetch<{
      ok: boolean;
      status: 'queued' | 'processing' | 'succeeded' | 'failed';
      progress?: number;
      videoUrl?: string;
      modelUsed?: string;
      error?: string;
    }>(`/api/ai/video/status/${encodeURIComponent(upstreamTaskId)}`),

  // Backup & targeted single-project restore (Lead only)
  getBackups: () =>
    apiFetch<{
      ok: boolean;
      backups: {
        backupId: string;
        label: string;
        createdAt: string;
        dbSizeBytes: number;
        uploadCount: number;
        uploadsTotalBytes?: number;
        projectCount: number;
        projects: {
          id: string;
          code: string;
          title: string;
          museum: string;
          category: string;
          status: string;
          stage: string;
          updatedAt: string;
          deletedAt?: string | null;
        }[];
      }[];
    }>('/api/admin/backups'),

  createBackup: (label?: string) =>
    apiFetch<{
      ok: boolean;
      backup: {
        backupId: string;
        label: string;
        createdAt: string;
        dbSizeBytes: number;
        uploadCount: number;
        projectCount: number;
        projects: {
          id: string;
          code: string;
          title: string;
          museum: string;
          category: string;
          status: string;
          stage: string;
          updatedAt: string;
        }[];
      };
    }>('/api/admin/backups', {
      method: 'POST',
      body: JSON.stringify({ label }),
    }),

  restoreProjectFromBackup: (backupId: string, taskId: string) =>
    apiFetch<{
      ok: boolean;
      backupId: string;
      restoredTask: { id: string; code: string; title: string; museum: string };
      restoredSnapshots: number;
      restoredFiles: number;
    }>(`/api/admin/backups/${encodeURIComponent(backupId)}/restore-project`, {
      method: 'POST',
      body: JSON.stringify({ taskId }),
    }),

  ai3d: (payload: { modelId?: ModelId; prompt: string; imageUrl?: string }) =>
    apiFetch<{ ok: boolean; taskId?: string; modelUrl?: string }>('/api/ai/3d', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
