import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { db, DB_PATH, UPLOADS_DIR, BACKUPS_DIR } from './db.mjs';

function formatBackupStamp(d = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(
    d.getMinutes()
  )}${pad(d.getSeconds())}`;
}

function safeBackupDir(backupId) {
  const clean = path.basename(String(backupId || '').trim());
  if (!clean || clean !== String(backupId || '').trim() || !/^[a-zA-Z0-9._-]+$/.test(clean)) {
    throw new Error('无效的备份包标识');
  }
  const resolved = path.resolve(BACKUPS_DIR, clean);
  const root = path.resolve(BACKUPS_DIR);
  if (!resolved.startsWith(root + path.sep)) {
    throw new Error('非法备份路径');
  }
  return { backupId: clean, dir: resolved };
}

function extractReferencedUploadNames(text) {
  const found = new Set();
  if (!text || typeof text !== 'string') return found;
  const regex = /\/uploads\/([a-zA-Z0-9._-]+)/g;
  let m;
  while ((m = regex.exec(text)) !== null) {
    if (m[1]) found.add(path.basename(m[1]));
  }
  return found;
}

export function createFullBackup(label = '手动备份') {
  fs.mkdirSync(BACKUPS_DIR, { recursive: true });

  // Flush WAL into main SQLite database file before copying
  try {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  } catch {
    // ignore if busy
  }

  let backupId = `backup-${formatBackupStamp()}`;
  let targetDir = path.join(BACKUPS_DIR, backupId);
  if (fs.existsSync(targetDir)) {
    backupId = `${backupId}-${Math.floor(Math.random() * 900 + 100)}`;
    targetDir = path.join(BACKUPS_DIR, backupId);
  }
  const targetUploadsDir = path.join(targetDir, 'uploads');
  fs.mkdirSync(targetUploadsDir, { recursive: true });

  const targetDbPath = path.join(targetDir, 'boyun.db');
  fs.copyFileSync(DB_PATH, targetDbPath);

  let uploadCount = 0;
  let uploadsTotalBytes = 0;
  if (fs.existsSync(UPLOADS_DIR)) {
    for (const entry of fs.readdirSync(UPLOADS_DIR, { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const src = path.join(UPLOADS_DIR, entry.name);
      const dst = path.join(targetUploadsDir, entry.name);
      try {
        fs.copyFileSync(src, dst);
        uploadCount += 1;
        uploadsTotalBytes += fs.statSync(src).size;
      } catch {
        // skip unreadable file
      }
    }
  }

  const taskRows = db
    .prepare(
      'SELECT id, status, stage, payload_json, updated_at, deleted_at FROM tasks ORDER BY updated_at DESC'
    )
    .all();

  const projects = taskRows.map((row) => {
    let parsed = {};
    try {
      parsed = JSON.parse(row.payload_json || '{}');
    } catch {
      parsed = {};
    }
    return {
      id: row.id,
      code: parsed.code || row.id,
      title: parsed.title || row.id,
      museum: parsed.museum || '',
      category: parsed.category || '',
      status: row.status,
      stage: row.stage,
      updatedAt: row.updated_at || '',
      deletedAt: row.deleted_at || null,
    };
  });

  const dbSizeBytes = fs.existsSync(targetDbPath) ? fs.statSync(targetDbPath).size : 0;
  const manifest = {
    backupId,
    label: String(label || '手动备份').slice(0, 80),
    createdAt: new Date().toISOString(),
    dbSizeBytes,
    uploadCount,
    uploadsTotalBytes,
    projectCount: projects.length,
    projects,
  };

  fs.writeFileSync(path.join(targetDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  return manifest;
}

export function listBackups() {
  if (!fs.existsSync(BACKUPS_DIR)) return [];
  const out = [];
  for (const entry of fs.readdirSync(BACKUPS_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const manifestPath = path.join(BACKUPS_DIR, entry.name, 'manifest.json');
    if (!fs.existsSync(manifestPath)) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      out.push(parsed);
    } catch {
      // skip malformed manifest
    }
  }
  out.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  return out;
}

export function restoreProjectFromBackup(backupId, targetTaskIdOrCode) {
  const { backupId: safeId, dir: backupDir } = safeBackupDir(backupId);
  const backupDbPath = path.join(backupDir, 'boyun.db');
  if (!fs.existsSync(backupDbPath)) {
    throw new Error(`备份包 ${safeId} 缺少数据库文件`);
  }
  const needle = String(targetTaskIdOrCode || '').trim();
  if (!needle) {
    throw new Error('请指定要恢复的项目 ID 或项目编号');
  }

  const backupDb = new DatabaseSync(backupDbPath, { open: true, readOnly: true });
  let targetRow = null;
  let targetSnapshots = [];
  try {
    const allTasks = backupDb.prepare('SELECT * FROM tasks').all();
    for (const row of allTasks) {
      let parsed = {};
      try {
        parsed = JSON.parse(row.payload_json || '{}');
      } catch {
        parsed = {};
      }
      if (row.id === needle || parsed.code === needle) {
        targetRow = row;
        break;
      }
    }
    if (!targetRow) {
      throw new Error(`在备份 ${safeId} 中未找到项目「${needle}」`);
    }
    try {
      targetSnapshots = backupDb
        .prepare('SELECT * FROM task_snapshots WHERE task_id = ? ORDER BY id ASC')
        .all(targetRow.id);
    } catch {
      targetSnapshots = [];
    }
  } finally {
    backupDb.close();
  }

  // Restore any referenced upload files missing from live uploads dir
  const backupUploadsDir = path.join(backupDir, 'uploads');
  const referencedFiles = new Set([
    ...extractReferencedUploadNames(targetRow.payload_json || ''),
    ...extractReferencedUploadNames(targetRow.canvas_graph_json || ''),
  ]);
  for (const snap of targetSnapshots) {
    for (const f of extractReferencedUploadNames(snap.payload_json || '')) referencedFiles.add(f);
    for (const f of extractReferencedUploadNames(snap.canvas_graph_json || '')) referencedFiles.add(f);
  }

  let restoredFiles = 0;
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  for (const fileName of referencedFiles) {
    const src = path.join(backupUploadsDir, fileName);
    const dst = path.join(UPLOADS_DIR, fileName);
    if (fs.existsSync(src) && !fs.existsSync(dst)) {
      fs.copyFileSync(src, dst);
      restoredFiles += 1;
    }
  }

  // Ensure live table columns exist and upsert ONLY the target project
  const liveCols = new Set(db.prepare('PRAGMA table_info(tasks)').all().map((c) => c.name));
  const candidateCols = [
    'id',
    'assignee_id',
    'collaborator_ids',
    'status',
    'stage',
    'payload_json',
    'deleted_at',
    'deleted_by',
    'created_at',
    'updated_at',
    'canvas_graph_json',
    'canvas_updated_at',
  ].filter((c) => liveCols.has(c) && Object.prototype.hasOwnProperty.call(targetRow, c));

  const placeholders = candidateCols.map(() => '?').join(', ');
  const values = candidateCols.map((c) => (c === 'deleted_at' || c === 'deleted_by' ? null : targetRow[c]));

  db.prepare(`INSERT OR REPLACE INTO tasks (${candidateCols.join(', ')}) VALUES (${placeholders})`).run(
    ...values
  );

  // Restore project snapshots (replace only this task's snapshots to match backup cleanly)
  let restoredSnapshots = 0;
  if (targetSnapshots.length > 0) {
    db.prepare('DELETE FROM task_snapshots WHERE task_id = ?').run(targetRow.id);
    const snapCols = new Set(db.prepare('PRAGMA table_info(task_snapshots)').all().map((c) => c.name));
    const hasCanvasCol = snapCols.has('canvas_graph_json');
    const insertSnap = hasCanvasCol
      ? db.prepare(
          `INSERT INTO task_snapshots (task_id, operator_id, operator_name, action_label, rev, payload_json, canvas_graph_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
      : db.prepare(
          `INSERT INTO task_snapshots (task_id, operator_id, operator_name, action_label, rev, payload_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        );
    for (const s of targetSnapshots) {
      if (hasCanvasCol) {
        insertSnap.run(
          s.task_id,
          s.operator_id || 'backup',
          s.operator_name || '备份恢复',
          s.action_label || '备份快照',
          s.rev || 1,
          s.payload_json || '{}',
          s.canvas_graph_json || '',
          s.created_at || new Date().toISOString()
        );
      } else {
        insertSnap.run(
          s.task_id,
          s.operator_id || 'backup',
          s.operator_name || '备份恢复',
          s.action_label || '备份快照',
          s.rev || 1,
          s.payload_json || '{}',
          s.created_at || new Date().toISOString()
        );
      }
      restoredSnapshots += 1;
    }
  }

  let restoredObj = {};
  try {
    restoredObj = JSON.parse(targetRow.payload_json || '{}');
  } catch {
    restoredObj = {};
  }

  return {
    ok: true,
    backupId: safeId,
    restoredTask: {
      id: targetRow.id,
      code: restoredObj.code || targetRow.id,
      title: restoredObj.title || targetRow.id,
      museum: restoredObj.museum || '',
    },
    restoredSnapshots,
    restoredFiles,
  };
}
