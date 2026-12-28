import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { encryptSecret, decryptSecret, hashPassword, maskSecret } from './crypto.mjs';
import { SEED_GROUPS, SEED_MODELS, SEED_TASKS, SEED_KNOWLEDGE, SEED_USERS } from './seedData.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = path.join(__dirname, 'data');
export const UPLOADS_DIR = path.join(__dirname, 'uploads');
export const DB_PATH = path.join(DATA_DIR, 'boyun.db');
export const BACKUPS_DIR = path.join(DATA_DIR, 'backups');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });
fs.mkdirSync(BACKUPS_DIR, { recursive: true });

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA busy_timeout = 5000;');
db.exec('PRAGMA synchronous = NORMAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS groups (
    name TEXT PRIMARY KEY,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'designer',
    status TEXT NOT NULL DEFAULT 'active',
    phone TEXT DEFAULT '',
    last_login_at TEXT DEFAULT '尚未登录',
    avatar_initials TEXT NOT NULL,
    group_name TEXT NOT NULL,
    specialty TEXT DEFAULT '',
    software_json TEXT NOT NULL DEFAULT '["Photoshop","Illustrator"]',
    active_tasks INTEGER NOT NULL DEFAULT 0,
    completed_tasks INTEGER NOT NULL DEFAULT 0,
    avg_lineart_hours REAL NOT NULL DEFAULT 0.8,
    avg_deepen_hours REAL NOT NULL DEFAULT 2.4,
    knowledge_contributions INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY,
    assignee_id TEXT NOT NULL,
    collaborator_ids TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'pending',
    stage TEXT NOT NULL DEFAULT 'lineart',
    payload_json TEXT NOT NULL,
    deleted_at TEXT DEFAULT NULL,
    deleted_by TEXT DEFAULT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS task_snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id TEXT NOT NULL,
    operator_id TEXT NOT NULL,
    operator_name TEXT NOT NULL,
    action_label TEXT NOT NULL,
    rev INTEGER NOT NULL DEFAULT 1,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );
  CREATE INDEX IF NOT EXISTS idx_task_snapshots_task_id ON task_snapshots(task_id, id DESC);

  CREATE TABLE IF NOT EXISTS knowledge_assets (
    id TEXT PRIMARY KEY,
    scope TEXT NOT NULL DEFAULT 'enterprise',
    author TEXT NOT NULL,
    department TEXT NOT NULL,
    reuse_count INTEGER NOT NULL DEFAULT 0,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS ai_models (
    id TEXT PRIMARY KEY,
    enabled INTEGER NOT NULL DEFAULT 1,
    company_api_key_enc TEXT NOT NULL DEFAULT '',
    company_secret_enc TEXT NOT NULL DEFAULT '',
    payload_json TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS user_model_keys (
    user_id TEXT NOT NULL,
    model_id TEXT NOT NULL,
    personal_api_key_enc TEXT NOT NULL DEFAULT '',
    personal_secret_enc TEXT NOT NULL DEFAULT '',
    personal_workflow_id TEXT NOT NULL DEFAULT '',
    personal_endpoint TEXT NOT NULL DEFAULT '',
    personal_model_version TEXT NOT NULL DEFAULT '',
    key_priority TEXT NOT NULL DEFAULT 'company_first',
    updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    PRIMARY KEY (user_id, model_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (model_id) REFERENCES ai_models(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS ai_call_logs (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    user_name TEXT NOT NULL,
    task_id TEXT DEFAULT '',
    task_title TEXT DEFAULT '',
    action TEXT NOT NULL,
    model_id TEXT NOT NULL,
    key_source TEXT NOT NULL,
    execution_mode TEXT NOT NULL DEFAULT 'live',
    status TEXT NOT NULL DEFAULT 'success',
    latency_ms INTEGER NOT NULL DEFAULT 0,
    prompt_summary TEXT DEFAULT '',
    result_url TEXT DEFAULT '',
    error_message TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    task_id TEXT NOT NULL,
    task_title TEXT NOT NULL DEFAULT '',
    recipient_id TEXT NOT NULL,
    sender_id TEXT NOT NULL,
    sender_name TEXT NOT NULL,
    sender_role TEXT NOT NULL DEFAULT 'designer',
    kind TEXT NOT NULL DEFAULT 'pin_comment',
    category TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL,
    due_at TEXT DEFAULT '',
    priority TEXT NOT NULL DEFAULT '普通',
    node_id TEXT DEFAULT '',
    pin_id TEXT DEFAULT '',
    is_read INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'open',
    reply_text TEXT DEFAULT '',
    replied_by TEXT DEFAULT '',
    replied_at TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );
  CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON notifications(recipient_id, is_read, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_notifications_sender ON notifications(sender_id, created_at DESC);
`);

function seedIfEmpty() {
  const userCount = db.prepare('SELECT COUNT(*) AS cnt FROM users').get().cnt;
  if (userCount === 0) {
    const insertGroup = db.prepare('INSERT OR IGNORE INTO groups (name) VALUES (?)');
    for (const g of SEED_GROUPS) insertGroup.run(g);

    const insertUser = db.prepare(`
      INSERT INTO users (
        id, name, email, password_hash, role, status, phone, last_login_at,
        avatar_initials, group_name, specialty, software_json,
        active_tasks, completed_tasks, avg_lineart_hours, avg_deepen_hours, knowledge_contributions
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const u of SEED_USERS) {
      insertUser.run(
        u.id,
        u.name,
        u.email.toLowerCase(),
        hashPassword(u.password),
        u.role,
        u.status,
        u.phone || '',
        u.lastLoginAt || '尚未登录',
        u.avatarInitials,
        u.group,
        u.specialty,
        JSON.stringify(u.software || ['Photoshop', 'Illustrator']),
        u.activeTasks || 0,
        u.completedTasks || 0,
        u.avgLineartHours || 0.8,
        u.avgDeepenHours || 2.4,
        u.knowledgeContributions || 0
      );
    }
  }

  const modelCount = db.prepare('SELECT COUNT(*) AS cnt FROM ai_models').get().cnt;
  if (modelCount === 0) {
    const insertModel = db.prepare(`
      INSERT INTO ai_models (id, enabled, company_api_key_enc, company_secret_enc, payload_json)
      VALUES (?, ?, ?, ?, ?)
    `);
    for (const m of SEED_MODELS) {
      const { apiKey, secretKey, ...restCfg } = m.apiConfig;
      const sanitized = { ...m, apiConfig: { ...restCfg, apiKey: '', secretKey: '' } };
      insertModel.run(
        m.id,
        m.enabled ? 1 : 0,
        encryptSecret(apiKey || ''),
        encryptSecret(secretKey || ''),
        JSON.stringify(sanitized)
      );
    }
  }

  const taskCount = db.prepare('SELECT COUNT(*) AS cnt FROM tasks').get().cnt;
  if (taskCount === 0) {
    const insertTask = db.prepare(
      'INSERT INTO tasks (id, assignee_id, status, stage, payload_json) VALUES (?, ?, ?, ?, ?)'
    );
    for (const t of SEED_TASKS) {
      insertTask.run(t.id, t.assigneeId, t.status, t.stage, JSON.stringify(t));
    }
  }

  const kbCount = db.prepare('SELECT COUNT(*) AS cnt FROM knowledge_assets').get().cnt;
  if (kbCount === 0) {
    const insertKb = db.prepare(
      'INSERT INTO knowledge_assets (id, scope, author, department, reuse_count, payload_json) VALUES (?, ?, ?, ?, ?, ?)'
    );
    for (const k of SEED_KNOWLEDGE) {
      insertKb.run(k.id, k.scope, k.author, k.department, k.reuseCount || 0, JSON.stringify(k));
    }
  }
}

seedIfEmpty();

// Safe idempotent migration: add per-user personal endpoint & model version overrides
function migrateUserModelKeyColumns() {
  try {
    const cols = db.prepare('PRAGMA table_info(user_model_keys)').all().map((c) => c.name);
    if (!cols.includes('personal_endpoint')) {
      db.exec("ALTER TABLE user_model_keys ADD COLUMN personal_endpoint TEXT NOT NULL DEFAULT ''");
    }
    if (!cols.includes('personal_model_version')) {
      db.exec("ALTER TABLE user_model_keys ADD COLUMN personal_model_version TEXT NOT NULL DEFAULT ''");
    }
  } catch {
    // ignore
  }
}

migrateUserModelKeyColumns();

// Safe idempotent migration: add cross-device freeform canvas graph sync columns to tasks
function migrateTaskCanvasColumns() {
  try {
    const cols = db.prepare('PRAGMA table_info(tasks)').all().map((c) => c.name);
    if (!cols.includes('canvas_graph_json')) {
      db.exec("ALTER TABLE tasks ADD COLUMN canvas_graph_json TEXT NOT NULL DEFAULT ''");
    }
    if (!cols.includes('canvas_updated_at')) {
      db.exec("ALTER TABLE tasks ADD COLUMN canvas_updated_at INTEGER NOT NULL DEFAULT 0");
    }
    const snapCols = db.prepare('PRAGMA table_info(task_snapshots)').all().map((c) => c.name);
    if (!snapCols.includes('canvas_graph_json')) {
      db.exec("ALTER TABLE task_snapshots ADD COLUMN canvas_graph_json TEXT NOT NULL DEFAULT ''");
    }
  } catch {
    // ignore
  }
}

migrateTaskCanvasColumns();

if (!db.prepare('PRAGMA table_info(tasks)').all().some((c) => c.name === 'collaborator_ids')) {
  db.exec("ALTER TABLE tasks ADD COLUMN collaborator_ids TEXT NOT NULL DEFAULT '[]'");
}

// Upgrade untouched legacy default seed modelVersion values to current 2026 flagship IDs
function migrateLegacySeedVersions() {
  const LEGACY_MAP = {
    chatgpt: { old: ['gpt-4o-mini', 'gpt-4o'], next: 'gpt-6.3-astra' },
    jimeng: { old: ['doubao-seedream-3-0-t2i-250415'], next: 'doubao-seedream-4-5' },
    doubao: { old: ['doubao-seedream-3-0-t2i-250415'], next: 'doubao-seed-2-0' },
  };
  const rows = db.prepare('SELECT id, payload_json FROM ai_models').all();
  for (const row of rows) {
    const rule = LEGACY_MAP[row.id];
    if (!rule) continue;
    try {
      const obj = JSON.parse(row.payload_json);
      const cur = obj?.apiConfig?.modelVersion;
      if (cur && rule.old.includes(cur)) {
        obj.apiConfig.modelVersion = rule.next;
        db.prepare('UPDATE ai_models SET payload_json = ? WHERE id = ?').run(
          JSON.stringify(obj),
          row.id
        );
      }
    } catch {
      // ignore malformed json
    }
  }
}

migrateLegacySeedVersions();

// Fix legacy task-03 inconsistent handled-teapot assets & purge auto-generated fake rev-def notes across DB
function migrateTask03ConsistentMaster() {
  try {
    const seedTask03 = SEED_TASKS.find((t) => t.id === 'task-03');
    const rows = db.prepare('SELECT id, payload_json FROM tasks').all();
    for (const row of rows) {
      const obj = JSON.parse(row.payload_json);
      let changed = false;

      // Remove legacy auto-generated placeholder notes (rev-def-*)
      if (Array.isArray(obj.revisionNotes) && obj.revisionNotes.some((n) => String(n.id || '').startsWith('rev-def-'))) {
        obj.revisionNotes = obj.revisionNotes.filter((n) => !String(n.id || '').startsWith('rev-def-'));
        changed = true;
      }

      // Sync task-03 to strictly consistent egg-shaped quick tea set assets
      if (row.id === 'task-03' && seedTask03) {
        const hasMismatch =
          obj?.consistency?.masterConceptId === 'c-301' ||
          (obj?.concepts || []).some((c) => c.image === '/assets/concept_landscape_tea.jpg') ||
          String(obj?.lineartImage || '').startsWith('/uploads/') ||
          String(obj?.inpaintAfterImage || '').startsWith('/uploads/');
        if (hasMismatch) {
          obj.concepts = seedTask03.concepts;
          obj.consistency = seedTask03.consistency;
          obj.lineartImage = seedTask03.lineartImage;
          obj.multiviewImage = seedTask03.multiviewImage;
          obj.packagingImage = seedTask03.packagingImage;
          obj.inpaintBeforeImage = seedTask03.inpaintBeforeImage;
          obj.inpaintAfterImage = seedTask03.inpaintAfterImage;
          changed = true;
        }
      }

      if (changed) {
        db.prepare('UPDATE tasks SET payload_json = ? WHERE id = ?').run(JSON.stringify(obj), row.id);
      }
    }
  } catch {
    // ignore
  }
}

migrateTask03ConsistentMaster();

export function rowToUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    password: '', // Never expose password hashes to frontend
    role: row.role,
    status: row.status,
    phone: row.phone || '',
    lastLoginAt: row.last_login_at || '尚未登录',
    avatarInitials: row.avatar_initials,
    group: row.group_name,
    specialty: row.specialty || '',
    software: JSON.parse(row.software_json || '["Photoshop","Illustrator"]'),
    activeTasks: row.active_tasks,
    completedTasks: row.completed_tasks,
    avgLineartHours: row.avg_lineart_hours,
    avgDeepenHours: row.avg_deepen_hours,
    knowledgeContributions: row.knowledge_contributions,
  };
}

export function listModelsForUser(userId, role) {
  const rows = db.prepare('SELECT * FROM ai_models ORDER BY rowid ASC').all();
  const userKeys = db
    .prepare('SELECT * FROM user_model_keys WHERE user_id = ?')
    .all(userId);
  const keyMap = new Map(userKeys.map((k) => [k.model_id, k]));

  // Count real calls in last 7 days per model
  const callCounts = db
    .prepare(
      `SELECT model_id, COUNT(*) AS cnt, AVG(latency_ms) AS avg_ms
       FROM ai_call_logs
       WHERE created_at >= datetime('now', 'localtime', '-7 days')
       GROUP BY model_id`
    )
    .all();
  const countMap = new Map(callCounts.map((r) => [r.model_id, r]));

  return rows
    .map((r) => {
      const base = JSON.parse(r.payload_json);
      // Personal custom models created by a designer stay private to that designer (+ lead visibility)
      if (base.ownerUserId && role !== 'lead' && base.ownerUserId !== userId) {
        return null;
      }
      const companyKeyPlain = decryptSecret(r.company_api_key_enc);
      const companySecretPlain = decryptSecret(r.company_secret_enc);
      const uk = keyMap.get(r.id);
      const personalKeyPlain = uk ? decryptSecret(uk.personal_api_key_enc) : '';
      const personalSecretPlain = uk ? decryptSecret(uk.personal_secret_enc) : '';
      const stats = countMap.get(r.id);
      const canManageEngine = role === 'lead' || (Boolean(base.isCustom) && base.ownerUserId === userId);

      return {
        ...base,
        enabled: Boolean(r.enabled),
        canManageEngine,
        pilotCallsThisWeek: stats ? Number(stats.cnt) : 0,
        avgLatencySec: stats && stats.avg_ms ? Math.max(1, Math.round(stats.avg_ms / 100) / 10) : base.avgLatencySec,
        apiConfig: {
          ...base.apiConfig,
          keyPriority: uk?.key_priority || base.apiConfig.keyPriority || 'company_first',
          // Never send raw plaintext keys to browser; send masked indicator so UI knows whether configured!
          apiKey: companyKeyPlain ? (role === 'lead' ? maskSecret(companyKeyPlain) : '已配置公司池 Key') : '',
          secretKey: companySecretPlain
            ? role === 'lead'
              ? maskSecret(companySecretPlain)
              : '已配置公司池 Secret'
            : '',
          personalApiKey: personalKeyPlain ? maskSecret(personalKeyPlain) : '',
          personalSecretKey: personalSecretPlain ? maskSecret(personalSecretPlain) : '',
          personalWorkflowId: uk?.personal_workflow_id || '',
          personalEndpoint: uk?.personal_endpoint || '',
          personalModelVersion: uk?.personal_model_version || '',
        },
      };
    })
    .filter(Boolean);
}

export function resolveExecutionKey(userId, modelId) {
  const mRow = db.prepare('SELECT * FROM ai_models WHERE id = ?').get(modelId);
  if (!mRow) return null;
  const base = JSON.parse(mRow.payload_json);
  const uk = db
    .prepare('SELECT * FROM user_model_keys WHERE user_id = ? AND model_id = ?')
    .get(userId, modelId);

  const companyKey = decryptSecret(mRow.company_api_key_enc);
  const companySecret = decryptSecret(mRow.company_secret_enc);
  const personalKey = uk ? decryptSecret(uk.personal_api_key_enc) : '';
  const personalSecret = uk ? decryptSecret(uk.personal_secret_enc) : '';
  const priority = uk?.key_priority || base.apiConfig?.keyPriority || 'company_first';

  let activeKey = '';
  let activeSecret = '';
  let keySource = 'local_fallback';

  if (priority === 'personal_first') {
    if (personalKey) {
      activeKey = personalKey;
      activeSecret = personalSecret;
      keySource = 'personal';
    } else if (companyKey) {
      activeKey = companyKey;
      activeSecret = companySecret;
      keySource = 'company';
    }
  } else {
    if (companyKey) {
      activeKey = companyKey;
      activeSecret = companySecret;
      keySource = 'company';
    } else if (personalKey) {
      activeKey = personalKey;
      activeSecret = personalSecret;
      keySource = 'personal';
    }
  }

  const isEnabled = Boolean(mRow.enabled);
  if (!isEnabled) {
    return {
      model: base,
      enabled: false,
      endpoint: base.apiConfig?.endpoint || '',
      modelVersion: base.apiConfig?.modelVersion || '',
      workflowLineartId: '',
      workflowDeepenId: '',
      timeoutSec: base.apiConfig?.timeoutSec || 45,
      activeKey: '',
      activeSecret: '',
      keySource: 'disabled',
      priority,
    };
  }

  const effectiveEndpoint =
    keySource === 'personal'
      ? uk?.personal_endpoint || base.apiConfig?.endpoint || ''
      : base.apiConfig?.endpoint || '';
  const effectiveModelVersion =
    keySource === 'personal'
      ? uk?.personal_model_version || base.apiConfig?.modelVersion || ''
      : base.apiConfig?.modelVersion || '';

  return {
    model: base,
    enabled: true,
    endpoint: effectiveEndpoint,
    modelVersion: effectiveModelVersion,
    workflowLineartId: uk?.personal_workflow_id || base.apiConfig?.workflowLineartId || '',
    workflowDeepenId: uk?.personal_workflow_id || base.apiConfig?.workflowDeepenId || '',
    timeoutSec: base.apiConfig?.timeoutSec || 45,
    activeKey,
    activeSecret,
    keySource,
    priority,
  };
}

export function getUserMonthlyCompanyCalls(userId, modelId) {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM ai_call_logs
       WHERE user_id = ?
         AND model_id = ?
         AND key_source = 'company'
         AND execution_mode = 'live'
         AND created_at >= datetime('now', 'localtime', 'start of month')`
    )
    .get(userId, modelId);
  return Number(row?.cnt || 0);
}

export function recordAiCallLog(entry) {
  const id = `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  db.prepare(`
    INSERT INTO ai_call_logs (
      id, user_id, user_name, task_id, task_title, action, model_id,
      key_source, execution_mode, status, latency_ms, prompt_summary, result_url, error_message
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    entry.userId,
    entry.userName,
    entry.taskId || '',
    entry.taskTitle || '',
    entry.action,
    entry.modelId,
    entry.keySource,
    entry.executionMode || 'live',
    entry.status || 'success',
    Math.round(entry.latencyMs || 0),
    (entry.promptSummary || '').slice(0, 160),
    entry.resultUrl || '',
    entry.errorMessage || ''
  );
  // Rolling prune: keep latest 2,000 log rows so long-running SQLite stays lean
  if (Math.random() < 0.05) {
    try {
      db.prepare(
        `DELETE FROM ai_call_logs WHERE rowid NOT IN (SELECT rowid FROM ai_call_logs ORDER BY rowid DESC LIMIT 2000)`
      ).run();
    } catch {
      // non-fatal
    }
  }
  return id;
}

export function getRuntimeMetrics(concurrency = { active: 0, peak: 0 }) {
  const sevenDays = db
    .prepare(
      `SELECT
         COUNT(*) AS total,
         SUM(CASE WHEN status = 'success' THEN 1 ELSE 0 END) AS ok_cnt,
         AVG(latency_ms) AS avg_ms,
         SUM(
           CASE
             WHEN action LIKE '%视频%' OR action LIKE '%3D%' THEN 10
             WHEN action LIKE '%生成%' OR action LIKE '%三视图%' OR action LIKE '%概念%' OR action LIKE '%方案%' OR action LIKE '%试穿%' THEN 4
             WHEN action LIKE '%精修%' OR action LIKE '%重绘%' OR action LIKE '%线稿%' OR action LIKE '%纹样%' THEN 3
             WHEN action LIKE '%识图%' OR action LIKE '%基因%' OR action LIKE '%部件%' THEN 2
             ELSE 1
           END
         ) AS compute_pts
       FROM ai_call_logs
       WHERE created_at >= datetime('now', 'localtime', '-7 days')`
    )
    .get();

  const totalCalls = Number(sevenDays?.total || 0);
  const okCalls = Number(sevenDays?.ok_cnt || 0);
  const successRate = totalCalls > 0 ? Number(((okCalls / totalCalls) * 100).toFixed(1)) : 100;
  const avgLatencyMs = Math.round(Number(sevenDays?.avg_ms || 0));
  const estimatedComputePoints7d = Number(sevenDays?.compute_pts || 0);

  let uploadBytes = 0;
  let uploadCount = 0;
  try {
    for (const f of fs.readdirSync(UPLOADS_DIR)) {
      const st = fs.statSync(path.join(UPLOADS_DIR, f));
      if (st.isFile()) {
        uploadBytes += st.size;
        uploadCount += 1;
      }
    }
  } catch {
    // ignore
  }
  const dbBytes = fs.existsSync(DB_PATH) ? fs.statSync(DB_PATH).size : 0;
  const totalBytes = uploadBytes + dbBytes;
  const storageLabel =
    totalBytes >= 1024 * 1024 * 1024
      ? `${(totalBytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
      : `${Math.max(0.1, totalBytes / (1024 * 1024)).toFixed(1)} MB`;

  const configuredCompanyKeys = db
    .prepare("SELECT COUNT(*) AS cnt FROM ai_models WHERE company_api_key_enc != ''")
    .get().cnt;

  return {
    totalCalls7d: totalCalls,
    successRate,
    avgLatencyMs,
    uploadCount,
    storageLabel,
    configuredCompanyKeys: Number(configuredCompanyKeys || 0),
    activeConcurrency: Number(concurrency?.active || 0),
    peakConcurrency: Number(concurrency?.peak || 0),
    estimatedComputePoints7d,
  };
}

