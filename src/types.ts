export type NavTab = 'tasks' | 'workbench' | 'knowledge' | 'team' | 'models';

export type UserRole = 'lead' | 'designer' | 'reviewer';

export type ModelId = string;

export type ModelProtocol = 'openai_compat' | 'volcengine' | 'liblib' | 'custom_rest';

export interface StageRoutingRule {
  id: string;
  label: string;
  primaryModelId: ModelId;
  fallbackModelId: ModelId;
  reason: string;
  exportFormat: string;
}

export type DesignStage = 'lineart' | 'concept' | 'deepen' | 'archive';

export type StudioToolMode =
  | 'lineart'
  | 'concept'
  | 'inpaint'
  | 'multiview'
  | 'packaging'
  | 'inspiration'
  | 'lighting'
  | 'typography'
  | '3d'
  | 'video'
  | 'bom';

export type TaskStatus = 'pending' | 'in_progress' | 'completed';

export type PermissionScope = 'personal' | 'department' | 'enterprise' | 'restricted';

/** Project-level organizational isolation: group-shared (cross-group isolated), public-shared, or assignees-only */
export type ProjectVisibilityScope = 'assignees_only' | 'group_shared' | 'public_shared';

export type KnowledgeType = 'artifact' | 'case' | 'prompt' | 'concept_note';

export type KeyAuthMode = 'enterprise_pool' | 'personal_byok';

export type KeyPriority = 'company_first' | 'personal_first';

export interface ModelApiConfig {
  keyMode: KeyAuthMode;
  keyPriority?: KeyPriority;
  endpoint: string;
  apiKey: string;
  personalApiKey?: string;
  personalSecretKey?: string;
  personalWorkflowId?: string;
  personalEndpoint?: string;
  personalModelVersion?: string;
  usePersonalOverride?: boolean;
  monthlyQuotaPerUser?: number;
  secretKey?: string;
  modelVersion?: string;
  workflowLineartId?: string;
  workflowDeepenId?: string;
  timeoutSec: number;
  disableTraining: boolean;
  lastTestedAt?: string;
  lastLatencyMs?: number;
}

export interface AIModelConfig {
  id: ModelId;
  name: string;
  shortName: string;
  tagline: string;
  billing: string;
  status: 'connected' | 'degraded';
  bestFor: string[];
  autoRouteStages: string[];
  accentColor: string;
  avgLatencySec: number;
  pilotCallsThisWeek: number;
  enabled: boolean;
  monogram?: string;
  protocol?: ModelProtocol;
  isCustom?: boolean;
  ownerUserId?: string;
  createdByName?: string;
  canManageEngine?: boolean;
  apiConfig: ModelApiConfig;
}

export type EmployeeStatus = 'active' | 'disabled';

export interface PilotDesigner {
  id: string;
  name: string;
  email: string;
  password: string;
  role: UserRole;
  status: EmployeeStatus;
  phone?: string;
  lastLoginAt?: string;
  avatarInitials: string;
  group: string;
  specialty: string;
  software: string[];
  activeTasks: number;
  completedTasks: number;
  avgLineartHours: number; // after AI
  avgDeepenHours: number;  // after AI
  knowledgeContributions: number;
}

export interface ConceptVariant {
  authorId?: string;
  authorName?: string;
  demoLayers?: { base: string; motif: string; scale: number };
  id: string;
  title: string;
  styleTag: string;
  image: string;
  modelId: ModelId;
  prompt: string;
  seed: number;
  aspectRatio: string;
  createdAt: string;
  isMaster?: boolean;
  notes?: string;
}

export interface ConsistencyProfile {
  locked: boolean;
  masterConceptId: string;
  silhouette: string;
  motifPlacement: string;
  structureRelation?: string;
  proportion?: string;
  colorPalette: { name: string; hex: string }[];
  materialFinish: string;
  immutableElements: string[];
  seedLock: number;
  refWeight: number;
}

export interface VersionSnapshot {
  id: string;
  version: string;
  stage: DesignStage;
  title: string;
  image: string;
  modelId: ModelId;
  author: string;
  timestamp: string;
  note: string;
  archivedToKB?: boolean;
}

export interface ElementPin {
  id: string;
  x: number; // percentage 0-100
  y: number; // percentage 0-100
  label: string;
  detail: string;
}

export interface RevisionNote {
  id: string;
  source: string;
  /** Structured reviewer organization: company internal vs museum partner */
  reviewerOrg?: 'company' | 'museum';
  reviewStage?: '公司初审' | '公司二审' | '博物馆初审' | '博物馆终审' | '设计师自记' | '样品反馈';
  decision?: 'pending' | 'approved' | 'revision_required';
  author?: string;
  createdAt?: string;
  content: string;
  versionRef: string;
  boundAssetTitle?: string;
  boundImageUrl?: string;
  boundRegion?: string;
  resolved: boolean;
}

export type ReferenceMaterialType = 'artifact_photo' | 'motif_detail' | 'hand_sketch' | 'material_ref';
export type ReferenceViewAngle = 'front' | 'side' | 'back' | 'top' | 'motif_detail' | 'other';

export interface ReferenceMaterial {
  id: string;
  name: string;
  url: string;
  originalFileName?: string;
  materialType: ReferenceMaterialType;
  viewAngle: ReferenceViewAngle;
  source: string;
  usageNote: string;
  uploadedBy: string;
  uploadedAt: string;
}

export type FormalAssetKind = 'product_render' | 'multiview' | 'material_spec' | 'exploded_parts' | 'packaging';

export interface FormalDesignVersion {
  id: string;
  versionLabel: string;
  title: string;
  assetKind: FormalAssetKind;
  imageUrl: string;
  fileName?: string;
  notes: string;
  isCurrentSubmission?: boolean;
  uploadedBy: string;
  uploadedAt: string;
}

export interface ProofingSwatch {
  name: string;
  hex: string;
  pantone: string;
  note?: string;
}

export interface ProofingCheckItem {
  id: string;
  label: string;
  confirmed: boolean;
  confirmedBy?: string;
  confirmedAt?: string;
}

export interface ProofingSpec {
  sku: string;
  linkedFinalVersion: string;
  dimensions: string;
  tolerance: string;
  materialSpec: string;
  surfaceFinish: string;
  structureNotes: string;
  packagingSpec: string;
  qcStandard: string;
  targetDeliveryDate: string;
  pantoneSwatches: ProofingSwatch[];
  confirmedChecklist: ProofingCheckItem[];
  updatedAt?: string;
}

export interface SampleRecord {
  id: string;
  round: '首次打样' | '二次打样' | '终审样品';
  photoUrl?: string;
  linkedProofingImageUrl?: string;
  feedback: string;
  status: '需修改' | '已确认';
  isFinalConfirmed?: boolean;
  linkedVersion: string;
  colorCheck?: '合格' | '有色差';
  structureCheck?: '合格' | '需调整';
  craftCheck?: '合格' | '有瑕疵';
  factoryName?: string;
  confirmedBy?: string;
  createdAt: string;
}

export interface DesignTask {
  id: string;
  code: string;
  title: string;
  museum: string;
  artifactName: string;
  dynasty: string;
  authScope: 'project_only' | 'enterprise_shared';
  category: string;
  materials: string[];
  constraints: string;
  brief: string;
  meetingNotesFile?: string;
  meetingNotesUrl?: string;
  elementPins?: ElementPin[];
  revisionNotes?: RevisionNote[];
  chatHistory?: {
    id: string;
    role: 'user' | 'assistant';
    text: string;
    timestamp: string;
    targetBadge?: string;
    modelUsed?: string;
    outputs?: {
      id: string;
      title: string;
      tag: string;
      imageUrl: string;
      beforeUrl?: string;
      isLineart?: boolean;
      prompt?: string;
    }[];
  }[];
  proofingSpec?: ProofingSpec;
  sampleRecords?: SampleRecord[];
  referenceMaterials?: ReferenceMaterial[];
  formalVersions?: FormalDesignVersion[];
  assigneeId: string;
  /** Multiple assigned designers who can enter and collaborate on the same project canvas (assigneeId = assigneeIds[0]) */
  assigneeIds?: string[];
  /** Owning design group for organizational group-level isolation */
  ownerGroup?: string;
  /** Project visibility scope: group_shared (组内共享·跨组隔离), public_shared (公共共享), assignees_only (仅协作者) */
  visibilityScope?: ProjectVisibilityScope;
  dispatchedBy: string;
  dispatchedAt: string;
  dueDate: string;
  priority: '高' | '中' | '普通';
  status: TaskStatus;
  stage: DesignStage;
  artifactImage: string;
  artifactFileName?: string;
  defaultArtifactImage?: string;
  sketchImage?: { name: string; url: string };
  customRefImage?: { name: string; url: string };
  lineartImage: string;
  concepts: ConceptVariant[];
  consistency: ConsistencyProfile;
  multiviewImage: string;
  packagingImage: string;
  inpaintBeforeImage: string;
  inpaintAfterImage: string;
  versions: VersionSnapshot[];
  baselineLineartHours: number;
  actualLineartHours: number;
  baselineDeepenHours: number;
  actualDeepenHours: number;
}

export interface KnowledgeAsset {
  id: string;
  type: KnowledgeType;
  title: string;
  museum: string;
  dynasty?: string;
  category: string;
  tags: string[];
  image: string;
  referenceImage?: string;
  prompt?: string;
  negativePrompt?: string;
  modelId?: ModelId;
  paramsSummary?: string;
  designPhilosophy: string;
  author: string;
  department: string;
  scope: PermissionScope;
  authNote?: string;
  /** External museum / reference source attribution for human verification */
  sourceUrl?: string;
  sourceLabel?: string;
  sourceTaskId?: string;
  sourceTaskTitle?: string;
  version?: string;
  applicableScene?: string;
  /** Non-lead submitted for enterprise sharing; awaits lead confirmation */
  pendingEnterpriseReview?: boolean;
  createdAt: string;
  reuseCount: number;
  recommended?: boolean;
}

export interface CanvasCollaborator {
  userId: string;
  name: string;
  avatarInitials: string;
  role: UserRole;
  color: string;
  activeNodeId?: string;
  /** World-space canvas pointer coordinates (px) */
  cursorX?: number;
  cursorY?: number;
  /** Current teammate gesture state on canvas */
  activity?: 'idle' | 'moving' | 'dragging';
  cursorUpdatedAt?: number;
  lastSeen: number;
}

export type NotificationKind = 'pin_comment' | 'designer_feedback' | 'feedback_reply';

export interface WorkspaceNotification {
  id: string;
  taskId: string;
  taskTitle: string;
  recipientId: string;
  recipientName?: string;
  senderId: string;
  senderName: string;
  senderRole: UserRole;
  kind: NotificationKind;
  category: string;
  content: string;
  dueAt?: string;
  priority: '高' | '普通';
  nodeId?: string;
  pinId?: string;
  isRead: boolean;
  status: 'open' | 'resolved';
  replyText?: string;
  repliedBy?: string;
  repliedAt?: string;
  createdAt: string;
}
