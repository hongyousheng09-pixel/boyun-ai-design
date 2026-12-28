import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import multer from 'multer';
import {
  db,
  UPLOADS_DIR,
  rowToUser,
  listModelsForUser,
  resolveExecutionKey,
  getUserMonthlyCompanyCalls,
  recordAiCallLog,
  getRuntimeMetrics,
} from './db.mjs';
import {
  createSvgCaptcha,
  encryptSecret,
  generateSessionToken,
  hashPassword,
  verifyPassword,
} from './crypto.mjs';
import {
  assertSafeOutboundUrlResolved,
  downloadRemoteImageToUploads,
  executeLiveAgentOrchestrate,
  executeLiveArtifactDna,
  executeLiveArtifactVision,
  executeLiveChat,
  executeLiveCulturalNarrative,
  executeLiveImageGeneration,
  executeLiveInpaint,
  executeLiveVisionDetectLayers,
  fetchProviderLiveModels,
  saveDataUrlToUploads,
  testProviderConnectivity,
} from './aiProviders.mjs';
import {
  createFullBackup,
  listBackups,
  restoreProjectFromBackup,
} from './backupManager.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const PORT = Number(process.env.PORT || 3001);

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', process.env.TRUST_PROXY === '1' ? 1 : false);
app.use(express.json({ limit: '30mb' }));
app.use(express.urlencoded({ extended: true, limit: '30mb' }));

// Global security headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' data: blob: https:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; connect-src 'self' ws: wss: http: https:; font-src 'self' data:; media-src 'self' data: blob:; frame-ancestors 'self'"
  );
  next();
});

function parseCookies(req) {
  const raw = req.headers.cookie || '';
  const map = {};
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) map[k] = decodeURIComponent(v);
  }
  return map;
}

function setSessionCookie(res, token, maxAgeSec = 86400) {
  res.setHeader(
    'Set-Cookie',
    `boyun_sid=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAgeSec}`
  );
}

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', 'boyun_sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');
}

function getTokenFromReq(req) {
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
  const cookies = parseCookies(req);
  if (cookies.boyun_sid) return cookies.boyun_sid;
  return '';
}

function requireUploadsAuth(req, res, next) {
  const token = getTokenFromReq(req);
  if (!token) return res.status(401).json({ error: '访问项目上传资源需要先登录' });
  const row = db
    .prepare(
      `SELECT s.expires_at, u.status
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = ?`
    )
    .get(token);
  if (!row || row.expires_at < Date.now() || row.status === 'disabled') {
    return res.status(401).json({ error: '登录会话已失效，无法访问受保护资源' });
  }
  next();
}

// Safe authenticated static serving for uploaded files (blocks anonymous access & inline script execution)
const SAFE_INLINE_MEDIA_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.mp4', '.webm']);
app.use(
  '/uploads',
  requireUploadsAuth,
  express.static(UPLOADS_DIR, {
    setHeaders: (res, filePath) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, max-age=3600');
      const ext = path.extname(filePath).toLowerCase();
      if (ext === '.svg') {
        res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
        res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
      } else if (!SAFE_INLINE_MEDIA_EXTS.has(ext)) {
        res.setHeader('Content-Disposition', 'attachment');
      }
    },
  })
);
if (fs.existsSync(PUBLIC_DIR)) {
  app.use('/assets', express.static(path.join(PUBLIC_DIR, 'assets')));
}

// Short-lived signed ephemeral reference image bridge (180s TTL) so cloud img2img APIs (e.g. Liblib Ultra)
// can securely fetch the current artifact reference image without exposing /uploads publicly.
const ephemeralRefStore = new Map();
function purgeEphemeralRefs() {
  const now = Date.now();
  for (const [tok, item] of ephemeralRefStore.entries()) {
    if (item.expiresAt < now) ephemeralRefStore.delete(tok);
  }
  while (ephemeralRefStore.size > 60) {
    const first = ephemeralRefStore.keys().next().value;
    if (!first) break;
    ephemeralRefStore.delete(first);
  }
}

function isPublicOriginHostname(hostname) {
  const h = String(hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return false;
  if (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '0.0.0.0' ||
    h === '::1' ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    /^10\./.test(h) ||
    /^192\.168\./.test(h) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(h)
  ) {
    return false;
  }
  return true;
}

function resolvePublicOriginFromReq(req) {
  const candidates = [];
  if (process.env.PUBLIC_BASE_URL) {
    candidates.push(String(process.env.PUBLIC_BASE_URL).trim());
  }
  if (req.headers.origin) {
    candidates.push(String(req.headers.origin).trim());
  }
  if (req.headers.referer) {
    candidates.push(String(req.headers.referer).trim());
  }
  const fwdHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim();
  const fwdProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
  if (fwdHost) candidates.push(`${fwdProto}://${fwdHost}`);
  const reqHost = String(req.headers.host || '').split(',')[0].trim();
  if (reqHost) candidates.push(`${fwdProto}://${reqHost}`);

  for (const raw of candidates) {
    try {
      const u = new URL(raw);
      if ((u.protocol === 'http:' || u.protocol === 'https:') && isPublicOriginHostname(u.hostname)) {
        return u.origin;
      }
    } catch {
      // ignore invalid header value
    }
  }
  return '';
}

function registerEphemeralRefBuffer(req, buf) {
  if (!buf || !Buffer.isBuffer(buf) || buf.length === 0) return '';
  const publicOrigin = resolvePublicOriginFromReq(req);
  if (!publicOrigin) return '';
  purgeEphemeralRefs();
  let mime = 'image/jpeg';
  let ext = 'jpg';
  if (buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    mime = 'image/png';
    ext = 'png';
  } else if (buf.length >= 4 && buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46) {
    mime = 'image/webp';
    ext = 'webp';
  }
  const token = `${crypto.randomBytes(16).toString('hex')}.${ext}`;
  ephemeralRefStore.set(token, { buf, mime, expiresAt: Date.now() + 180_000 });
  const refUrl = `${publicOrigin}/api/public-ref/${token}`;
  console.log(`[AI Ref Bridge] 公网参考图链接已生成: ${refUrl}`);
  return refUrl;
}

app.get('/api/public-ref/:token', (req, res) => {
  purgeEphemeralRefs();
  const entry = ephemeralRefStore.get(String(req.params.token || ''));
  if (!entry || entry.expiresAt < Date.now()) {
    return res.status(404).end();
  }
  res.setHeader('Content-Type', entry.mime);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(entry.buf);
});

// Bounded in-memory captcha store (max 2,000 entries) + brute-force & captcha rate limiters
const captchaStore = new Map();
const MAX_CAPTCHA_ENTRIES = 2000;
const loginAttemptStore = new Map();
const captchaRateStore = new Map();
function purgeExpiredCaptchas() {
  const now = Date.now();
  for (const [id, entry] of captchaStore.entries()) {
    if (entry.expiresAt < now) captchaStore.delete(id);
  }
  while (captchaStore.size >= MAX_CAPTCHA_ENTRIES) {
    const oldestKey = captchaStore.keys().next().value;
    if (!oldestKey) break;
    captchaStore.delete(oldestKey);
  }
  for (const [key, entry] of loginAttemptStore.entries()) {
    if (entry.resetAt < now) loginAttemptStore.delete(key);
  }
  for (const [key, entry] of captchaRateStore.entries()) {
    if (entry.resetAt < now) captchaRateStore.delete(key);
  }
}

function getClientKey(req) {
  return process.env.TRUST_PROXY === '1'
    ? req.ip || req.socket?.remoteAddress || 'unknown'
    : req.socket?.remoteAddress || 'unknown';
}

// Strict upload allowlist (prevents Stored XSS via .html / .svg / .js uploads)
const ALLOWED_UPLOAD_EXTS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.mp4',
  '.webm',
  '.pdf',
  '.doc',
  '.docx',
  '.txt',
  '.md',
  '.psd',
  '.ai',
]);
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeExt = ALLOWED_UPLOAD_EXTS.has(ext) ? ext : '.bin';
    cb(null, `upload-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${safeExt}`);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 60 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!ALLOWED_UPLOAD_EXTS.has(ext)) {
      return cb(new Error('不支持的文件类型（仅允许图片、MP4/WebM 视频、PDF、Word、TXT、PSD、AI 文件）'));
    }
    cb(null, true);
  },
});

function nowLabel() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `今日 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function friendlyAiError(err, fallback = '云端模型调用失败') {
  const raw = String(err?.message || '').trim();
  if (!raw) return fallback;
  if (/aborted|abort|timeout|ETIMEDOUT|ECONNRESET/i.test(raw)) {
    return '上游生图请求超时（排队较久或同时生图过多），请稍后重试或减少并发数量';
  }
  return raw;
}

function shortDateTime() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function requireAuth(req, res, next) {
  const token = getTokenFromReq(req);
  if (!token) return res.status(401).json({ error: '未登录或会话已过期' });
  const row = db
    .prepare(
      `SELECT s.token, s.expires_at, u.*
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = ?`
    )
    .get(token);
  if (!row || row.expires_at < Date.now()) {
    if (row) db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return res.status(401).json({ error: '登录会话已失效，请重新登录' });
  }
  if (row.status === 'disabled') {
    return res.status(403).json({ error: '该账号已被停用，请联系设计主管' });
  }
  req.authToken = token;
  req.userRow = row;
  req.user = rowToUser(row);
  next();
}

function requireLead(req, res, next) {
  if (req.user?.role !== 'lead') {
    return res.status(403).json({ error: '仅设计主管可执行此操作' });
  }
  next();
}

function requireNonReviewer(req, res, next) {
  if (req.user?.role === 'reviewer') {
    return res.status(403).json({ error: '当前为公司审核人员（只读批注）角色，仅支持浏览与图钉批注' });
  }
  next();
}

const VALID_USER_ROLES = new Set(['lead', 'designer', 'reviewer']);
const aiConcurrency = { active: 0, peak: 0 };
function getFullMetrics() {
  return getRuntimeMetrics(aiConcurrency);
}

const VALID_TASK_STATUSES = new Set(['pending', 'in_progress', 'completed']);
const VALID_TASK_STAGES = new Set(['lineart', 'concept', 'deepen', 'archive']);

// Multi-designer task assignment helpers (backwards-compatible with legacy single assignee_id)
function getTaskAssigneeIds(taskRowOrObj) {
  if (!taskRowOrObj) return [];
  let obj = taskRowOrObj;
  if (typeof taskRowOrObj.payload_json === 'string') {
    try {
      obj = JSON.parse(taskRowOrObj.payload_json);
    } catch {
      obj = {};
    }
  }
  const raw = Array.isArray(obj?.assigneeIds) ? obj.assigneeIds : [];
  const out = [];
  const seen = new Set();
  for (const id of raw) {
    if (typeof id === 'string' && id.trim() && !seen.has(id.trim())) {
      seen.add(id.trim());
      out.push(id.trim());
    }
  }
  const primary = obj?.assigneeId || taskRowOrObj.assignee_id;
  if (typeof primary === 'string' && primary.trim() && !seen.has(primary.trim())) {
    out.unshift(primary.trim());
  }
  return out;
}

function normalizeTaskAssignees(taskObj, fallbackAssigneeId = '') {
  if (!taskObj || typeof taskObj !== 'object') return taskObj;
  const ids = getTaskAssigneeIds({ ...taskObj, assignee_id: taskObj.assigneeId || fallbackAssigneeId });
  const primary = ids[0] || taskObj.assigneeId || fallbackAssigneeId || '';
  return {
    ...taskObj,
    assigneeId: primary,
    assigneeIds: ids.length > 0 ? ids : primary ? [primary] : [],
  };
}

function isUserAssignedToTask(userId, taskRowOrObj) {
  if (!userId || !taskRowOrObj) return false;
  if (taskRowOrObj.assignee_id === userId) return true;
  return getTaskAssigneeIds(taskRowOrObj).includes(userId);
}

function validateActiveAssignees(rawIds, fallbackId) {
  const candidates =
    Array.isArray(rawIds) && rawIds.length > 0 ? rawIds : fallbackId ? [fallbackId] : [];
  const unique = [];
  for (const id of candidates) {
    if (typeof id === 'string' && id.trim() && !unique.includes(id.trim())) {
      unique.push(id.trim());
    }
  }
  if (unique.length === 0) return { error: '请至少选择一名负责设计师' };
  const validIds = [];
  for (const id of unique.slice(0, 12)) {
    const u = db.prepare('SELECT id, status FROM users WHERE id = ?').get(id);
    if (!u || u.status !== 'active') {
      return { error: '所选负责设计师不存在或已被停用' };
    }
    validIds.push(u.id);
  }
  return { assigneeIds: validIds, primaryId: validIds[0] };
}

// Live collaborative canvas presence + real-time SSE broadcast (即时设计 / Figma style multiplayer cursors)
const COLLAB_COLORS = ['#0D5C54', '#2563EB', '#7C3AED', '#D97706', '#DB2777', '#059669'];
const CANVAS_PRESENCE_TTL_MS = 18_000;
const canvasPresenceByTask = new Map();
const canvasSseClientsByTask = new Map();

function pickCollabColor(userId) {
  const str = String(userId || '');
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
  return COLLAB_COLORS[h % COLLAB_COLORS.length];
}

function getActiveCollaborators(taskId) {
  const now = Date.now();
  const room = canvasPresenceByTask.get(taskId);
  if (!room) return [];
  const active = [];
  for (const [uid, entry] of room.entries()) {
    if (now - entry.lastSeen > CANVAS_PRESENCE_TTL_MS) {
      room.delete(uid);
    } else {
      active.push(entry);
    }
  }
  if (room.size === 0) canvasPresenceByTask.delete(taskId);
  active.sort((a, b) => a.userId.localeCompare(b.userId));
  return active;
}

function broadcastCanvasEvent(taskId, eventName, payload, excludeUserId = '') {
  const clients = canvasSseClientsByTask.get(taskId);
  if (!clients || clients.size === 0) return;
  const chunk = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of clients) {
    if (excludeUserId && client.userId === excludeUserId) continue;
    try {
      client.res.write(chunk);
    } catch {
      clients.delete(client);
    }
  }
  if (clients.size === 0) canvasSseClientsByTask.delete(taskId);
}

function touchCanvasPresence(taskId, user, patch = {}) {
  const now = Date.now();
  let room = canvasPresenceByTask.get(taskId);
  if (!room) {
    room = new Map();
    canvasPresenceByTask.set(taskId, room);
  }
  if (user?.id) {
    const prev = room.get(user.id) || {};
    const opts = typeof patch === 'string' ? { activeNodeId: patch } : patch || {};
    const hasCursorX = typeof opts.cursorX === 'number' && Number.isFinite(opts.cursorX);
    const hasCursorY = typeof opts.cursorY === 'number' && Number.isFinite(opts.cursorY);
    const nextActiveNodeId =
      typeof opts.activeNodeId === 'string'
        ? opts.activeNodeId.slice(0, 80)
        : prev.activeNodeId || '';
    const nextActivity =
      opts.activity === 'dragging' || opts.activity === 'moving' || opts.activity === 'idle'
        ? opts.activity
        : prev.activity || 'idle';
    room.set(user.id, {
      userId: user.id,
      name: user.name || '设计师',
      avatarInitials: user.avatar_initials || user.avatarInitials || (user.name || '设').slice(-2),
      role: user.role || 'designer',
      color: pickCollabColor(user.id),
      activeNodeId: nextActiveNodeId,
      cursorX: hasCursorX ? Math.round(opts.cursorX) : prev.cursorX,
      cursorY: hasCursorY ? Math.round(opts.cursorY) : prev.cursorY,
      activity: nextActivity,
      cursorUpdatedAt: hasCursorX && hasCursorY ? now : prev.cursorUpdatedAt,
      lastSeen: now,
    });
  }
  return getActiveCollaborators(taskId);
}

function removeCanvasPresence(taskId, userId) {
  const room = canvasPresenceByTask.get(taskId);
  if (!room || !userId) return getActiveCollaborators(taskId);
  room.delete(userId);
  if (room.size === 0) canvasPresenceByTask.delete(taskId);
  return getActiveCollaborators(taskId);
}

function mergeNodePins(existingPins, incomingPins) {
  const ex = Array.isArray(existingPins) ? existingPins : [];
  const inc = Array.isArray(incomingPins) ? incomingPins : [];
  if (ex.length === 0 && inc.length === 0) return undefined;
  const map = new Map();
  for (const p of ex) {
    if (p && typeof p.id === 'string') map.set(p.id, p);
  }
  for (const p of inc) {
    if (p && typeof p.id === 'string') map.set(p.id, p);
  }
  return Array.from(map.values()).slice(0, 60);
}

function mergeCanvasGraphs(existingGraph, incomingNodes, incomingEdges, incomingSections, incomingTombstones, savedAt, userName) {
  const exNodes = Array.isArray(existingGraph?.nodes) ? existingGraph.nodes : [];
  const exEdges = Array.isArray(existingGraph?.edges) ? existingGraph.edges : [];
  const exSections = Array.isArray(existingGraph?.stageSections) ? existingGraph.stageSections : [];
  const exSavedAt = Number(existingGraph?.savedAt || 0);
  const exTombstones =
    existingGraph?.tombstones && typeof existingGraph.tombstones === 'object' ? existingGraph.tombstones : {};

  // Merge tombstones (keep max deletion timestamp per nodeId, capped to latest 120)
  const rawTombstones = { ...exTombstones };
  if (incomingTombstones && typeof incomingTombstones === 'object') {
    for (const [id, ts] of Object.entries(incomingTombstones)) {
      const n = Number(ts) || 0;
      if (id && n > (Number(rawTombstones[id]) || 0)) {
        rawTombstones[id] = n;
      }
    }
  }
  const mergedTombstones = Object.fromEntries(
    Object.entries(rawTombstones)
      .sort((a, b) => Number(b[1]) - Number(a[1]))
      .slice(0, 120)
  );

  const exMap = new Map(exNodes.filter((n) => n && typeof n.id === 'string').map((n) => [n.id, n]));
  const incMap = new Map(incomingNodes.filter((n) => n && typeof n.id === 'string').map((n) => [n.id, n]));

  const orderedIds = [];
  const seen = new Set();
  for (const n of incomingNodes) {
    if (n && typeof n.id === 'string' && !seen.has(n.id)) {
      seen.add(n.id);
      orderedIds.push(n.id);
    }
  }
  for (const n of exNodes) {
    if (n && typeof n.id === 'string' && !seen.has(n.id)) {
      seen.add(n.id);
      orderedIds.push(n.id);
    }
  }

  let mergedFromOthers = false;
  const mergedNodes = [];
  for (const id of orderedIds) {
    if (mergedNodes.length >= 120) break;
    const deletedAt = Number(mergedTombstones[id] || 0);
    const ex = exMap.get(id);
    const inc = incMap.get(id);
    if (ex && inc) {
      const exTs = Number(ex.updatedAt || exSavedAt || 0);
      const incTs = Number(inc.updatedAt || savedAt || 0);
      if (deletedAt > Math.max(exTs, incTs)) {
        mergedFromOthers = true;
        continue;
      }
      const winner = exTs > incTs ? ex : inc;
      if (exTs > incTs) mergedFromOthers = true;
      const mergedPins = mergeNodePins(ex.pins, inc.pins);
      mergedNodes.push({
        ...winner,
        updatedAt: Math.max(exTs, incTs),
        ...(mergedPins ? { pins: mergedPins } : {}),
      });
    } else if (inc) {
      const incTs = Number(inc.updatedAt || savedAt || 0);
      if (deletedAt > incTs) {
        mergedFromOthers = true;
        continue;
      }
      mergedNodes.push({ ...inc, updatedAt: incTs, updatedBy: inc.updatedBy || userName });
    } else if (ex) {
      const exTs = Number(ex.updatedAt || exSavedAt || 0);
      if (deletedAt > exTs) {
        continue;
      }
      // Teammate created this node while current user didn't have it yet
      mergedFromOthers = true;
      mergedNodes.push({ ...ex, updatedAt: exTs });
    }
  }

  const aliveIds = new Set(mergedNodes.map((n) => n.id));
  const edgeMap = new Map();
  for (const e of [...exEdges, ...incomingEdges]) {
    if (!e || typeof e.from !== 'string' || typeof e.to !== 'string') continue;
    if (!aliveIds.has(e.from) || !aliveIds.has(e.to)) continue;
    const key = e.id || `${e.from}->${e.to}`;
    edgeMap.set(key, e);
  }
  const mergedEdges = Array.from(edgeMap.values()).slice(0, 240);
  const stageSections = incomingSections.length > 0 ? incomingSections.slice(0, 12) : exSections.slice(0, 12);

  return {
    graph: {
      nodes: mergedNodes,
      edges: mergedEdges,
      stageSections,
      tombstones: mergedTombstones,
      savedAt,
      updatedBy: userName,
    },
    mergedFromOthers,
  };
}

const VALID_VISIBILITY_SCOPES = new Set(['assignees_only', 'group_shared', 'public_shared']);

function getUserGroupById(userId) {
  if (!userId) return '';
  const row = db.prepare('SELECT group_name FROM users WHERE id = ?').get(userId);
  return row?.group_name || '';
}

function getTaskOwnerGroup(taskRowOrObj) {
  if (!taskRowOrObj) return '';
  let obj = taskRowOrObj;
  if (typeof taskRowOrObj.payload_json === 'string') {
    try {
      obj = JSON.parse(taskRowOrObj.payload_json);
    } catch {
      obj = {};
    }
  }
  if (typeof obj?.ownerGroup === 'string' && obj.ownerGroup.trim()) {
    return obj.ownerGroup.trim();
  }
  const primaryId = obj?.assigneeId || taskRowOrObj.assignee_id || '';
  return getUserGroupById(primaryId);
}

function getTaskVisibilityScope(taskRowOrObj) {
  if (!taskRowOrObj) return 'group_shared';
  let obj = taskRowOrObj;
  if (typeof taskRowOrObj.payload_json === 'string') {
    try {
      obj = JSON.parse(taskRowOrObj.payload_json);
    } catch {
      obj = {};
    }
  }
  if (VALID_VISIBILITY_SCOPES.has(obj?.visibilityScope)) {
    return obj.visibilityScope;
  }
  if (obj?.authScope === 'enterprise_shared') return 'public_shared';
  return 'group_shared';
}

function canEditTask(user, taskRowOrObj) {
  if (!user || !taskRowOrObj) return false;
  if (user.role === 'lead') return true;
  if (user.role === 'reviewer') return false;
  return isUserAssignedToTask(user.id, taskRowOrObj);
}

function canViewTask(user, taskRowOrObj) {
  if (!user || !taskRowOrObj) return false;
  if (user.role === 'lead' || user.role === 'reviewer') return true;
  if (isUserAssignedToTask(user.id, taskRowOrObj)) return true;
  const scope = getTaskVisibilityScope(taskRowOrObj);
  if (scope === 'public_shared') return true;
  if (scope === 'group_shared') {
    const ownerGroup = getTaskOwnerGroup(taskRowOrObj);
    return Boolean(ownerGroup && user.group && ownerGroup === user.group);
  }
  return false;
}

function getMyMuseums(userId) {
  const rows = db.prepare('SELECT assignee_id, payload_json FROM tasks WHERE deleted_at IS NULL').all();
  const set = new Set();
  for (const r of rows) {
    if (!isUserAssignedToTask(userId, r)) continue;
    try {
      const t = JSON.parse(r.payload_json);
      if (t.museum) set.add(t.museum);
    } catch {
      // ignore
    }
  }
  return set;
}

function countPendingReviews(user) {
  if (user.role !== 'lead') return 0;
  return db.prepare("SELECT count(*) AS n FROM knowledge_assets WHERE json_type(payload_json, '$.pendingEnterpriseReview') = 'true'").get().n;
}

function canAccessKnowledge(user, asset, myMuseums) {
  if (!user || !asset) return false;
  if (user.role === 'lead') return true;
  if (user.role === 'reviewer') return asset.scope !== 'personal';
  if (asset.scope === 'enterprise') return true;
  if (asset.scope === 'department') return asset.department === user.group;
  if (asset.scope === 'personal') return asset.author === user.name;
  if (asset.scope === 'restricted') {
    return (myMuseums && myMuseums.has(asset.museum)) || asset.author === user.name;
  }
  return false;
}

function assertTaskAccess(req, taskRow, mode = 'view') {
  if (!taskRow) return null;
  if (req.user.role === 'lead') return null;
  if (mode === 'edit') {
    if (!canEditTask(req.user, taskRow)) {
      return '当前仅项目指派协作者与主管可编辑此项目（同组/公共共享成员为只读参考模式）';
    }
    return null;
  }
  if (!canViewTask(req.user, taskRow)) {
    return '跨组权限隔离：您无权查看其他设计小组的非公开项目';
  }
  return null;
}

// Per-user SSE stream for instant pop-up notifications (annotations with deadline + designer-to-lead feedback)
const userNotificationSseClients = new Map();

function broadcastUserNotification(userId, eventName, payload) {
  const set = userNotificationSseClients.get(userId);
  if (!set || set.size === 0) return;
  const chunk = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of set) {
    try {
      res.write(chunk);
    } catch {
      set.delete(res);
    }
  }
  if (set.size === 0) userNotificationSseClients.delete(userId);
}

function rowToNotification(row, userNameMap) {
  if (!row) return null;
  return {
    id: row.id,
    taskId: row.task_id,
    taskTitle: row.task_title || '',
    recipientId: row.recipient_id,
    recipientName: userNameMap?.get(row.recipient_id) || '',
    senderId: row.sender_id,
    senderName: row.sender_name,
    senderRole: row.sender_role || 'designer',
    kind: row.kind || 'pin_comment',
    category: row.category || '',
    content: row.content || '',
    dueAt: row.due_at || '',
    priority: row.priority === '高' ? '高' : '普通',
    nodeId: row.node_id || '',
    pinId: row.pin_id || '',
    isRead: Boolean(row.is_read),
    status: row.status === 'resolved' ? 'resolved' : 'open',
    replyText: row.reply_text || '',
    repliedBy: row.replied_by || '',
    repliedAt: row.replied_at || '',
    createdAt: row.created_at || '',
  };
}

function enforceModelEnabledAndQuota(req, resolved) {
  if (!resolved) return null;
  if (resolved.enabled === false) {
    return {
      status: 403,
      error: `AI 引擎「${resolved.model?.shortName || resolved.model?.id || ''}」已被设计主管停用，请切换其他可用模型`,
    };
  }
  if (resolved.activeKey && resolved.keySource === 'company') {
    const quota = Number(resolved.model?.apiConfig?.monthlyQuotaPerUser || 0);
    if (quota > 0) {
      const used = getUserMonthlyCompanyCalls(req.user.id, resolved.model.id);
      if (used >= quota) {
        return {
          status: 429,
          error: `本月「${resolved.model.shortName}」公司池配额已用完（${used}/${quota} 次），请在模型中心绑定个人 Key 或联系设计主管扩容`,
        };
      }
    }
  }
  return null;
}

function readLocalAssetBuffer(imageUrl) {
  if (!imageUrl || typeof imageUrl !== 'string') return null;
  if (imageUrl.startsWith('data:')) {
    const match = /^data:[^;]+;base64,(.+)$/.exec(imageUrl);
    return match ? Buffer.from(match[1], 'base64') : null;
  }
  const clean = imageUrl.replace(/^https?:\/\/[^/]+/, '').split('?')[0].split('#')[0];
  let filePath = '';
  if (clean.startsWith('/uploads/')) {
    const uploadsRoot = path.resolve(UPLOADS_DIR);
    const candidate = path.resolve(uploadsRoot, path.basename(clean));
    if (candidate.startsWith(uploadsRoot + path.sep)) filePath = candidate;
  } else if (clean.startsWith('/assets/')) {
    const assetsRoot = path.resolve(PUBLIC_DIR, 'assets');
    const rel = clean.slice('/assets/'.length).replace(/^\/+/, '');
    const candidate = path.resolve(assetsRoot, rel);
    if (candidate.startsWith(assetsRoot + path.sep)) filePath = candidate;
  }
  if (filePath && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    return fs.readFileSync(filePath);
  }
  return null;
}

// ==================== HEALTH ====================
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, db: 'sqlite', uptimeSec: Math.round(process.uptime()) });
});

// ==================== AUTH & CAPTCHA ====================
app.get('/api/auth/captcha', (req, res) => {
  purgeExpiredCaptchas();
  const clientIp = getClientKey(req);
  const rate = captchaRateStore.get(clientIp) || { count: 0, resetAt: Date.now() + 60 * 1000 };
  if (rate.count >= 60) {
    return res.status(429).json({ error: '获取验证码过于频繁，请稍后再试' });
  }
  rate.count += 1;
  captchaRateStore.set(clientIp, rate);

  const cap = createSvgCaptcha();
  captchaStore.set(cap.id, { code: cap.code, expiresAt: Date.now() + 5 * 60 * 1000 });
  res.json({ captchaId: cap.id, svgDataUrl: cap.svgDataUrl });
});

app.post('/api/auth/login', (req, res) => {
  purgeExpiredCaptchas();
  const { email, password, captchaId, captchaCode, remember } = req.body || {};
  const normalized = String(email || '').trim().toLowerCase();
  const clientIp = getClientKey(req);
  const ipKey = `ip:${clientIp}`;
  const acctKey = normalized ? `acct:${normalized}` : '';
  const ipRate = loginAttemptStore.get(ipKey) || { count: 0, resetAt: Date.now() + 10 * 60 * 1000 };
  const acctRate = acctKey
    ? loginAttemptStore.get(acctKey) || { count: 0, resetAt: Date.now() + 10 * 60 * 1000 }
    : null;
  if (ipRate.count >= 15 || (acctRate && acctRate.count >= 15)) {
    return res.status(429).json({ error: '登录尝试过于频繁，请 10 分钟后再试' });
  }
  const bumpFail = () => {
    ipRate.count += 1;
    loginAttemptStore.set(ipKey, ipRate);
    if (acctKey && acctRate) {
      acctRate.count += 1;
      loginAttemptStore.set(acctKey, acctRate);
    }
  };

  if (!normalized) return res.status(400).json({ error: '请输入邮箱或账号' });
  if (!password) return res.status(400).json({ error: '请输入登录密码' });

  // Server-side captcha verification (one-time)
  const cap = captchaStore.get(captchaId);
  captchaStore.delete(captchaId);
  if (!cap || cap.code.toUpperCase() !== String(captchaCode || '').trim().toUpperCase()) {
    bumpFail();
    return res.status(400).json({ error: '验证码不正确或已过期，请刷新后重试' });
  }

  const userRow = db
    .prepare(
      `SELECT * FROM users
       WHERE lower(email) = ?
          OR lower(name) = ?
          OR lower(substr(email, 1, instr(email, '@') - 1)) = ?`
    )
    .get(normalized, normalized, normalized);
  if (!userRow) {
    bumpFail();
    return res.status(401).json({ error: '账号不存在，请联系设计主管在「员工管理」中开通' });
  }
  if (userRow.status === 'disabled') {
    return res.status(403).json({ error: '该账号已被停用，请联系设计主管恢复权限' });
  }
  if (!verifyPassword(password, userRow.password_hash)) {
    bumpFail();
    return res.status(401).json({ error: '登录密码不正确，请检查后重试' });
  }

  loginAttemptStore.delete(ipKey);
  if (acctKey) loginAttemptStore.delete(acctKey);
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());

  const token = generateSessionToken();
  const ttlMs = remember ? 7 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
  const loginTime = nowLabel();
  db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(
    token,
    userRow.id,
    Date.now() + ttlMs
  );
  db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(loginTime, userRow.id);
  setSessionCookie(res, token, Math.round(ttlMs / 1000));

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(userRow.id);
  res.json({ token, user: rowToUser(updated) });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  setSessionCookie(res, req.authToken, 7 * 24 * 60 * 60);
  res.json({ user: req.user });
});

app.post('/api/auth/logout', requireAuth, (req, res) => {
  db.prepare('DELETE FROM sessions WHERE token = ?').run(req.authToken);
  clearSessionCookie(res);
  res.json({ ok: true });
});

app.post('/api/auth/change-password', requireAuth, (req, res) => {
  const { oldPassword, newPassword } = req.body || {};
  if (!verifyPassword(oldPassword, req.userRow.password_hash)) {
    return res.status(400).json({ error: '原密码不正确' });
  }
  if (!newPassword || String(newPassword).trim().length < 6) {
    return res.status(400).json({ error: '新密码长度不能少于 6 位' });
  }
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
    hashPassword(String(newPassword).trim()),
    req.user.id
  );
  // Revoke all other sessions for this user except the current active token
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND token != ?').run(req.user.id, req.authToken);
  res.json({ ok: true });
});

const DEFAULT_STAGE_ROUTING = [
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

function getStageRouting() {
  try {
    const row = db.prepare("SELECT value_json FROM app_settings WHERE key = 'stage_routing'").get();
    if (row?.value_json) {
      const parsed = JSON.parse(row.value_json);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // fallback to default
  }
  return DEFAULT_STAGE_ROUTING;
}

// ==================== BOOTSTRAP (Initial authenticated workspace load) ====================
app.get('/api/bootstrap', requireAuth, (req, res) => {
  setSessionCookie(res, req.authToken, 7 * 24 * 60 * 60);
  const isLead = req.user.role === 'lead';
  const canViewAllTasks = isLead || req.user.role === 'reviewer';
  const groupRows = db.prepare('SELECT name FROM groups ORDER BY rowid ASC').all();
  const userRows = db.prepare('SELECT * FROM users ORDER BY rowid ASC').all();
  const allActiveTaskRows = db
    .prepare('SELECT assignee_id, status, payload_json FROM tasks WHERE deleted_at IS NULL ORDER BY updated_at DESC, rowid ASC')
    .all();
  const userGroupById = new Map(userRows.map((u) => [u.id, u.group_name]));
  const visibleTaskRows = canViewAllTasks
    ? allActiveTaskRows
    : allActiveTaskRows.filter((r) => canViewTask(req.user, r));
  const parsedTasks = visibleTaskRows.map((r) => {
    const norm = normalizeTaskAssignees(JSON.parse(r.payload_json), r.assignee_id);
    const ownerGroup = norm.ownerGroup || userGroupById.get(norm.assigneeId) || '文创综合组';
    const visibilityScope = getTaskVisibilityScope(norm);
    return { ...norm, ownerGroup, visibilityScope };
  });
  const myMuseums = new Set(
    parsedTasks.filter((t) => isUserAssignedToTask(req.user.id, t)).map((t) => t.museum)
  );

  const kbRows = db.prepare('SELECT payload_json FROM knowledge_assets ORDER BY rowid DESC').all();
  const allKb = kbRows.map((r) => JSON.parse(r.payload_json));
  const visibleKb = allKb.filter((asset) => canAccessKnowledge(req.user, asset, myMuseums));

  const logs = isLead
    ? db.prepare('SELECT * FROM ai_call_logs ORDER BY rowid DESC LIMIT 30').all()
    : db
        .prepare('SELECT * FROM ai_call_logs WHERE user_id = ? ORDER BY rowid DESC LIMIT 30')
        .all(req.user.id);

  // Compute real live stats per employee directly from SQLite tasks & knowledge_assets (counting multi-assignee collaborations)
  const activeCountByUser = new Map();
  const completedCountByUser = new Map();
  for (const tr of allActiveTaskRows) {
    const ids = getTaskAssigneeIds(tr);
    for (const uid of ids) {
      if (tr.status === 'completed') {
        completedCountByUser.set(uid, (completedCountByUser.get(uid) || 0) + 1);
      } else {
        activeCountByUser.set(uid, (activeCountByUser.get(uid) || 0) + 1);
      }
    }
  }
  const kbCountByAuthor = new Map();
  for (const kb of allKb) {
    if (kb.author) {
      kbCountByAuthor.set(kb.author, (kbCountByAuthor.get(kb.author) || 0) + 1);
    }
  }

  // Privacy isolation: strip other employees' phone/lastLoginAt for non-lead users
  const employees = userRows.map((u) => {
    const clean = {
      ...rowToUser(u),
      activeTasks: activeCountByUser.get(u.id) || 0,
      completedTasks: completedCountByUser.get(u.id) || 0,
      knowledgeContributions: kbCountByAuthor.get(u.name) || 0,
    };
    if (!isLead && clean.id !== req.user.id) {
      return { ...clean, phone: '', lastLoginAt: '' };
    }
    return clean;
  });

  res.json({
    user: req.user,
    groups: groupRows.map((g) => g.name),
    employees,
    tasks: parsedTasks,
    knowledge: visibleKb,
    totalKnowledgeCount: allKb.length,
    pendingCount: countPendingReviews(req.user),
    models: listModelsForUser(req.user.id, req.user.role),
    routingRules: getStageRouting(),
    callLogs: logs,
    metrics: getFullMetrics(),
  });
});

// ==================== BACKUP & TARGETED PROJECT RESTORE (LEAD ONLY) ====================
app.get('/api/admin/backups', requireAuth, requireLead, (_req, res) => {
  try {
    res.json({ ok: true, backups: listBackups() });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : '读取备份列表失败' });
  }
});

app.post('/api/admin/backups', requireAuth, requireLead, (req, res) => {
  try {
    const label = String(req.body?.label || `手动备份（${req.user.name}）`).trim();
    const manifest = createFullBackup(label);
    res.json({ ok: true, backup: manifest });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : '创建备份失败' });
  }
});

app.post('/api/admin/backups/:backupId/restore-project', requireAuth, requireLead, (req, res) => {
  try {
    const backupId = req.params.backupId;
    const taskId = String(req.body?.taskId || '').trim();
    const result = restoreProjectFromBackup(backupId, taskId);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '项目恢复失败' });
  }
});

// ==================== REAL FILE UPLOADS ====================
app.post('/api/admin/clear-samples', requireAuth, requireLead, (_req, res) => {
  db.prepare("DELETE FROM tasks WHERE id IN ('task-01','task-02','task-03','task-04')").run();
  db.prepare(
    "DELETE FROM knowledge_assets WHERE id IN ('kb-01','kb-02','kb-03','kb-04','kb-05','kb-06')"
  ).run();
  res.json({ ok: true });
});

app.post('/api/uploads', requireAuth, requireNonReviewer, upload.single('file'), (req, res) => {
  if (req.file) {
    return res.json({
      url: `/uploads/${req.file.filename}`,
      filename: req.file.originalname,
      size: req.file.size,
    });
  }
  const { dataUrl, prefix } = req.body || {};
  if (dataUrl) {
    const url = saveDataUrlToUploads(dataUrl, prefix || 'upload');
    if (url) return res.json({ url, filename: path.basename(url) });
  }
  return res.status(400).json({ error: '未收到有效上传文件' });
});

// Strictly sanitized SVG upload dedicated to auto-vectorized lineart (served with CSP sandbox header)
app.post('/api/uploads/svg', requireAuth, requireNonReviewer, (req, res) => {
  const { svgString = '', prefix = 'lineart' } = req.body || {};
  if (typeof svgString !== 'string' || svgString.length < 20 || svgString.length > 6 * 1024 * 1024) {
    return res.status(400).json({ error: 'SVG 内容无效或超出大小限制（上限 6MB）' });
  }
  const trimmed = svgString.trim();
  if (!trimmed.includes('<svg') || !trimmed.includes('</svg>')) {
    return res.status(400).json({ error: '仅允许上传合法 SVG 矢量文档' });
  }
  // Strip any active/scriptable/external content
  const sanitized = trimmed
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<(iframe|object|embed|applet|meta|link|image)[^>]*>([\s\S]*?<\/\1>)?/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(?:xlink:)?href\s*=\s*("[^"]*"|'[^']*')/gi, '')
    .replace(/javascript:/gi, '');
  const safePrefix = String(prefix || 'lineart').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'lineart';
  const filename = `${safePrefix}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.svg`;
  const uploadsRoot = path.resolve(UPLOADS_DIR);
  const fullPath = path.resolve(uploadsRoot, filename);
  if (!fullPath.startsWith(uploadsRoot + path.sep)) {
    return res.status(400).json({ error: '非法存储路径' });
  }
  fs.writeFileSync(fullPath, sanitized, 'utf8');
  return res.json({ url: `/uploads/${filename}`, filename });
});

app.delete('/api/uploads/:filename', requireAuth, requireLead, (req, res) => {
  const safeName = path.basename(req.params.filename || '');
  const full = path.join(UPLOADS_DIR, safeName);
  if (fs.existsSync(full)) {
    try {
      fs.unlinkSync(full);
    } catch {
      // ignore
    }
  }
  res.json({ ok: true });
});

// Ensure soft-delete columns exist on existing DBs (safe idempotent migration)
try {
  const taskCols = db.prepare('PRAGMA table_info(tasks)').all().map((c) => c.name);
  if (!taskCols.includes('deleted_at')) {
    db.exec('ALTER TABLE tasks ADD COLUMN deleted_at TEXT DEFAULT NULL');
  }
  if (!taskCols.includes('deleted_by')) {
    db.exec('ALTER TABLE tasks ADD COLUMN deleted_by TEXT DEFAULT NULL');
  }
} catch {
  // ignore
}

function saveTaskSnapshot(taskId, operator, actionLabel, payloadObj, explicitCanvasJson = null) {
  try {
    let canvasJson = typeof explicitCanvasJson === 'string' ? explicitCanvasJson : '';
    if (!canvasJson) {
      const row = db.prepare('SELECT canvas_graph_json FROM tasks WHERE id = ?').get(taskId);
      canvasJson = row?.canvas_graph_json || '';
    }
    db.prepare(
      `INSERT INTO task_snapshots (task_id, operator_id, operator_name, action_label, rev, payload_json, canvas_graph_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now', 'localtime'))`
    ).run(
      taskId,
      operator?.id || 'system',
      operator?.name || '系统',
      actionLabel || '项目更新',
      Number(payloadObj?._rev || 1),
      JSON.stringify(payloadObj),
      canvasJson
    );
    // Keep latest 20 snapshots per project
    db.prepare(
      `DELETE FROM task_snapshots
       WHERE task_id = ? AND id NOT IN (
         SELECT id FROM task_snapshots WHERE task_id = ? ORDER BY id DESC LIMIT 20
       )`
    ).run(taskId, taskId);
  } catch {
    // non-fatal
  }
}

function inferSnapshotAction(prevPayload, nextBody) {
  const prevRevCount = (prevPayload?.revisionNotes || []).length;
  const nextRevCount = (nextBody?.revisionNotes || []).length;
  if (nextRevCount > prevRevCount) return '新增审核批注/修改意见';
  const prevVerCount = (prevPayload?.versions || []).length;
  const nextVerCount = (nextBody?.versions || []).length;
  if (nextVerCount > prevVerCount) {
    const newest = nextBody.versions?.[0]?.title;
    return newest ? `画布出图/改稿：${String(newest).slice(0, 18)}` : '画布新增设计版本';
  }
  if (nextBody?.proofingSpec && JSON.stringify(nextBody.proofingSpec) !== JSON.stringify(prevPayload?.proofingSpec)) {
    return '更新打样工艺单 / 样品反馈';
  }
  if (nextBody?.title && nextBody.title !== prevPayload?.title) {
    return `修改项目信息（${String(nextBody.title).slice(0, 16)}）`;
  }
  if (nextBody?.stage && nextBody.stage !== prevPayload?.stage) {
    return `切换项目阶段（${nextBody.stage}）`;
  }
  return '更新项目成果与配置';
}

// ==================== TASKS CRUD (WITH GROUP-LEVEL RBAC, RECYCLE BIN & SNAPSHOTS) ====================
app.get('/api/tasks', requireAuth, (req, res) => {
  const allRows = db
    .prepare('SELECT assignee_id, payload_json FROM tasks WHERE deleted_at IS NULL ORDER BY updated_at DESC, rowid ASC')
    .all();
  const rows =
    req.user.role === 'lead' || req.user.role === 'reviewer'
      ? allRows
      : allRows.filter((r) => canViewTask(req.user, r));
  res.json({
    tasks: rows.map((r) => {
      const norm = normalizeTaskAssignees(JSON.parse(r.payload_json), r.assignee_id);
      return {
        ...norm,
        ownerGroup: norm.ownerGroup || getUserGroupById(norm.assigneeId) || '文创综合组',
        visibilityScope: getTaskVisibilityScope(norm),
      };
    }),
  });
});

// Recycle Bin: list soft-deleted projects (Lead only)
app.get('/api/tasks/trash', requireAuth, requireLead, (_req, res) => {
  const rows = db
    .prepare('SELECT id, payload_json, deleted_at, deleted_by FROM tasks WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC')
    .all();
  res.json({
    trashed: rows.map((r) => {
      const task = JSON.parse(r.payload_json);
      return {
        id: r.id,
        title: task.title,
        code: task.code,
        museum: task.museum,
        category: task.category,
        deletedAt: r.deleted_at,
        deletedBy: r.deleted_by || '设计主管',
        task,
      };
    }),
  });
});

// Restore a soft-deleted project from Recycle Bin (Lead only)
app.post('/api/tasks/:id/restore', requireAuth, requireLead, (req, res) => {
  const existing = db.prepare('SELECT * FROM tasks WHERE id = ? AND deleted_at IS NOT NULL').get(req.params.id);
  if (!existing) return res.status(404).json({ error: '回收站中未找到该项目' });
  db.prepare(`UPDATE tasks SET deleted_at = NULL, deleted_by = NULL, updated_at = datetime('now', 'localtime') WHERE id = ?`).run(
    req.params.id
  );
  res.json({ task: JSON.parse(existing.payload_json) });
});

// Permanently delete a project that is already in Recycle Bin (Lead only)
app.delete('/api/tasks/:id/permanent', requireAuth, requireLead, (req, res) => {
  db.prepare('DELETE FROM task_snapshots WHERE task_id = ?').run(req.params.id);
  db.prepare('DELETE FROM tasks WHERE id = ? AND deleted_at IS NOT NULL').run(req.params.id);
  res.json({ ok: true });
});

// List automatic version snapshots for a task
// Cross-device & Multi-Designer Real-Time Freeform Canvas Graph Sync
app.get('/api/tasks/:id/canvas', requireAuth, (req, res) => {
  const existing = db
    .prepare('SELECT id, assignee_id, payload_json, canvas_graph_json, canvas_updated_at FROM tasks WHERE id = ? AND deleted_at IS NULL')
    .get(req.params.id);
  if (!existing) return res.status(404).json({ error: '项目不存在' });
  const accessErr = assertTaskAccess(req, existing);
  if (accessErr) return res.status(403).json({ error: accessErr });

  const activeNodeId = typeof req.query.activeNodeId === 'string' ? req.query.activeNodeId : '';
  const collaborators = touchCanvasPresence(req.params.id, req.user, activeNodeId);
  const updatedAt = Number(existing.canvas_updated_at || 0);
  const since = Number(req.query.since || 0);

  if (since > 0 && updatedAt <= since) {
    return res.json({ unchanged: true, graph: null, updatedAt, collaborators });
  }
  if (!existing.canvas_graph_json) {
    return res.json({ unchanged: false, graph: null, updatedAt: 0, collaborators });
  }
  try {
    const parsed = JSON.parse(existing.canvas_graph_json);
    return res.json({
      unchanged: false,
      graph: parsed,
      updatedAt,
      updatedBy: parsed?.updatedBy || '',
      collaborators,
    });
  } catch {
    return res.json({ unchanged: false, graph: null, updatedAt: 0, collaborators });
  }
});

app.put('/api/tasks/:id/canvas', requireAuth, (req, res) => {
  const existing = db
    .prepare('SELECT id, assignee_id, payload_json, canvas_graph_json, canvas_updated_at FROM tasks WHERE id = ? AND deleted_at IS NULL')
    .get(req.params.id);
  if (!existing) return res.status(404).json({ error: '项目不存在' });
  const accessErr = assertTaskAccess(req, existing);
  if (accessErr) return res.status(403).json({ error: accessErr });

  const body = req.body || {};
  const rawNodes = Array.isArray(body.nodes) ? body.nodes : [];
  const activeNodeId = typeof body.activeNodeId === 'string' ? body.activeNodeId : '';
  const collaborators = touchCanvasPresence(req.params.id, req.user, activeNodeId);
  const prevUpdatedAt = Number(existing.canvas_updated_at || 0);
  const savedAt = Math.max(Number(body.savedAt) || Date.now(), prevUpdatedAt + 1);

  // Reviewers or same-group/public read-only viewers may ONLY update pins; layout/images/prompts/edges remain protected!
  const isReadOnlyEditor = !canEditTask(req.user, existing);
  if (req.user.role === 'reviewer' || isReadOnlyEditor) {
    if (!existing.canvas_graph_json) {
      return res.json({ ok: true, savedAt: prevUpdatedAt || savedAt, collaborators });
    }
    try {
      const currentGraph = JSON.parse(existing.canvas_graph_json);
      const incomingPinsById = new Map(
        rawNodes
          .filter((n) => n && typeof n.id === 'string' && Array.isArray(n.pins))
          .map((n) => [n.id, n.pins.slice(0, 60)])
      );
      const mergedNodes = (Array.isArray(currentGraph.nodes) ? currentGraph.nodes : []).map((n) => {
        if (!incomingPinsById.has(n.id)) return n;
        const mergedPins = mergeNodePins(n.pins, incomingPinsById.get(n.id));
        return { ...n, ...(mergedPins ? { pins: mergedPins } : {}) };
      });
      const nextGraph = { ...currentGraph, nodes: mergedNodes, savedAt, updatedBy: req.user.name };
      db.prepare("UPDATE tasks SET canvas_graph_json = ?, canvas_updated_at = ?, updated_at = datetime('now', 'localtime') WHERE id = ?").run(
        JSON.stringify(nextGraph),
        savedAt,
        req.params.id
      );
      broadcastCanvasEvent(
        req.params.id,
        'canvas_updated',
        { updatedAt: savedAt, updatedBy: req.user.name || '审核员', userId: req.user.id },
        req.user.id
      );
      return res.json({ ok: true, savedAt, graph: nextGraph, collaborators });
    } catch {
      return res.status(500).json({ error: '批注同步失败' });
    }
  }

  const rawEdges = Array.isArray(body.edges) ? body.edges : [];
  const rawSections = Array.isArray(body.stageSections) ? body.stageSections : [];
  const safeUrl = (u) => (typeof u === 'string' && u.startsWith('data:') && u.length > 180000 ? '' : u);
  const cleanNodes = rawNodes.slice(0, 120).map((n) => ({
    ...n,
    imageUrl: safeUrl(n.imageUrl),
    svgUrl: safeUrl(n.svgUrl),
    beforeUrl: safeUrl(n.beforeUrl),
    loading: false,
    loadingText: undefined,
  }));

  let existingGraph = null;
  if (existing.canvas_graph_json) {
    try {
      existingGraph = JSON.parse(existing.canvas_graph_json);
    } catch {
      existingGraph = null;
    }
  }

  const { graph: mergedGraph, mergedFromOthers } = mergeCanvasGraphs(
    existingGraph,
    cleanNodes,
    rawEdges.slice(0, 240),
    rawSections.slice(0, 12),
    body.tombstones,
    savedAt,
    req.user.name || '设计师'
  );

  db.prepare("UPDATE tasks SET canvas_graph_json = ?, canvas_updated_at = ?, updated_at = datetime('now', 'localtime') WHERE id = ?").run(
    JSON.stringify(mergedGraph),
    savedAt,
    req.params.id
  );
  broadcastCanvasEvent(
    req.params.id,
    'canvas_updated',
    { updatedAt: savedAt, updatedBy: req.user.name || '设计师', userId: req.user.id },
    req.user.id
  );
  res.json({
    ok: true,
    savedAt,
    mergedFromOthers,
    graph: mergedFromOthers ? mergedGraph : undefined,
    collaborators,
  });
});

// Real-time SSE stream for multiplayer cursors & instant canvas sync (即时设计 / Figma style)
app.get('/api/tasks/:id/canvas/stream', requireAuth, (req, res) => {
  const existing = db
    .prepare('SELECT id, assignee_id, payload_json FROM tasks WHERE id = ? AND deleted_at IS NULL')
    .get(req.params.id);
  if (!existing) return res.status(404).json({ error: '项目不存在' });
  const accessErr = assertTaskAccess(req, existing);
  if (accessErr) return res.status(403).json({ error: accessErr });

  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders?.();

  const taskId = req.params.id;
  let clients = canvasSseClientsByTask.get(taskId);
  if (!clients) {
    clients = new Set();
    canvasSseClientsByTask.set(taskId, clients);
  }
  const clientEntry = { userId: req.user.id, res };
  clients.add(clientEntry);

  const collaborators = touchCanvasPresence(taskId, req.user, {});
  res.write(`event: presence\ndata: ${JSON.stringify({ collaborators })}\n\n`);
  broadcastCanvasEvent(taskId, 'presence', { collaborators }, req.user.id);

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(heartbeat);
    }
  }, 15_000);

  req.on('close', () => {
    clearInterval(heartbeat);
    const set = canvasSseClientsByTask.get(taskId);
    if (set) {
      set.delete(clientEntry);
      if (set.size === 0) canvasSseClientsByTask.delete(taskId);
    }
    const stillConnected = set && Array.from(set).some((c) => c.userId === req.user.id);
    if (!stillConnected) {
      const remaining = removeCanvasPresence(taskId, req.user.id);
      broadcastCanvasEvent(taskId, 'presence', { collaborators: remaining });
    }
  });
});

// High-frequency pointer/cursor presence update (~100ms throttled from client)
app.post('/api/tasks/:id/presence', requireAuth, (req, res) => {
  const existing = db
    .prepare('SELECT id, assignee_id, payload_json FROM tasks WHERE id = ? AND deleted_at IS NULL')
    .get(req.params.id);
  if (!existing) return res.status(404).json({ error: '项目不存在' });
  const accessErr = assertTaskAccess(req, existing);
  if (accessErr) return res.status(403).json({ error: accessErr });

  const body = req.body || {};
  const collaborators = touchCanvasPresence(req.params.id, req.user, {
    cursorX: typeof body.cursorX === 'number' ? body.cursorX : undefined,
    cursorY: typeof body.cursorY === 'number' ? body.cursorY : undefined,
    activeNodeId: typeof body.activeNodeId === 'string' ? body.activeNodeId : undefined,
    activity: body.activity,
  });
  broadcastCanvasEvent(req.params.id, 'presence', { collaborators }, req.user.id);
  res.json({ ok: true, collaborators });
});

// Clean immediate leave when user exits canvas or closes browser tab
app.delete('/api/tasks/:id/presence', requireAuth, (req, res) => {
  const remaining = removeCanvasPresence(req.params.id, req.user.id);
  broadcastCanvasEvent(req.params.id, 'presence', { collaborators: remaining });
  res.json({ ok: true });
});

app.get('/api/tasks/:id/snapshots', requireAuth, (req, res) => {
  const existing = db.prepare('SELECT * FROM tasks WHERE id = ? AND deleted_at IS NULL').get(req.params.id);
  if (!existing) return res.status(404).json({ error: '项目不存在' });
  const accessErr = assertTaskAccess(req, existing, 'view');
  if (accessErr) return res.status(403).json({ error: accessErr });
  const rows = db
    .prepare(
      'SELECT id, operator_name, action_label, rev, length(canvas_graph_json) AS canvas_len, created_at FROM task_snapshots WHERE task_id = ? ORDER BY id DESC LIMIT 20'
    )
    .all(req.params.id);
  res.json({
    snapshots: rows.map((r) => ({
      id: r.id,
      operatorName: r.operator_name,
      actionLabel: r.action_label,
      rev: r.rev,
      hasCanvasGraph: Number(r.canvas_len || 0) > 2,
      createdAt: r.created_at,
    })),
  });
});

// Create a manual full-canvas + task snapshot
app.post('/api/tasks/:id/snapshots', requireAuth, requireNonReviewer, (req, res) => {
  const existing = db.prepare('SELECT * FROM tasks WHERE id = ? AND deleted_at IS NULL').get(req.params.id);
  if (!existing) return res.status(404).json({ error: '项目不存在' });
  if (req.user.role !== 'lead' && !isUserAssignedToTask(req.user.id, existing)) {
    return res.status(403).json({ error: '无权限为他人项目保存快照' });
  }
  const label = String(req.body?.actionLabel || '手动保存画布快照').trim().slice(0, 60) || '手动保存画布快照';
  const payloadObj = JSON.parse(existing.payload_json);
  const explicitCanvas =
    req.body?.canvasGraph && typeof req.body.canvasGraph === 'object'
      ? JSON.stringify(req.body.canvasGraph)
      : existing.canvas_graph_json || '';
  saveTaskSnapshot(req.params.id, req.user, label, payloadObj, explicitCanvas);
  res.json({ ok: true });
});

// Rollback project to a chosen snapshot (backs up current state first so rollback itself is undoable!)
app.post('/api/tasks/:id/snapshots/:snapId/rollback', requireAuth, requireNonReviewer, (req, res) => {
  const existing = db.prepare('SELECT * FROM tasks WHERE id = ? AND deleted_at IS NULL').get(req.params.id);
  if (!existing) return res.status(404).json({ error: '项目不存在' });
  if (req.user.role !== 'lead' && !isUserAssignedToTask(req.user.id, existing)) {
    return res.status(403).json({ error: '无权限回滚他人项目' });
  }
  const snap = db
    .prepare('SELECT * FROM task_snapshots WHERE id = ? AND task_id = ?')
    .get(Number(req.params.snapId), req.params.id);
  if (!snap) return res.status(404).json({ error: '目标历史快照不存在' });

  const currentPayload = JSON.parse(existing.payload_json);
  saveTaskSnapshot(req.params.id, req.user, '回滚前自动安全备份', currentPayload, existing.canvas_graph_json || '');

  const restoredPayload = JSON.parse(snap.payload_json);
  const nextTask = normalizeTaskAssignees(
    {
      ...restoredPayload,
      id: req.params.id,
      _rev: Number(currentPayload._rev || 0) + 1,
      _lastUpdatedBy: req.user.id,
    },
    existing.assignee_id
  );
  const nextStatus = VALID_TASK_STATUSES.has(nextTask.status) ? nextTask.status : existing.status;
  const nextStage = VALID_TASK_STAGES.has(nextTask.stage) ? nextTask.stage : existing.stage;
  let restoredCanvasGraph = null;
  const canvasUpdatedAt = Date.now();
  if (snap.canvas_graph_json && snap.canvas_graph_json.length > 2) {
    try {
      restoredCanvasGraph = JSON.parse(snap.canvas_graph_json);
      db.prepare(
        `UPDATE tasks SET assignee_id = ?, status = ?, stage = ?, payload_json = ?, canvas_graph_json = ?, canvas_updated_at = ?, updated_at = datetime('now', 'localtime') WHERE id = ?`
      ).run(
        nextTask.assigneeId || existing.assignee_id,
        nextStatus,
        nextStage,
        JSON.stringify(nextTask),
        snap.canvas_graph_json,
        canvasUpdatedAt,
        req.params.id
      );
    } catch {
      db.prepare(
        `UPDATE tasks SET assignee_id = ?, status = ?, stage = ?, payload_json = ?, updated_at = datetime('now', 'localtime') WHERE id = ?`
      ).run(nextTask.assigneeId || existing.assignee_id, nextStatus, nextStage, JSON.stringify(nextTask), req.params.id);
    }
  } else {
    db.prepare(
      `UPDATE tasks SET assignee_id = ?, status = ?, stage = ?, payload_json = ?, updated_at = datetime('now', 'localtime') WHERE id = ?`
    ).run(nextTask.assigneeId || existing.assignee_id, nextStatus, nextStage, JSON.stringify(nextTask), req.params.id);
  }
  res.json({ task: nextTask, canvasGraph: restoredCanvasGraph, canvasUpdatedAt: restoredCanvasGraph ? canvasUpdatedAt : 0 });
});

app.post('/api/tasks', requireAuth, requireNonReviewer, (req, res) => {
  const task = req.body;
  if (!task?.id || !task?.title) {
    return res.status(400).json({ error: '缺少必要项目字段' });
  }
  // Leads can dispatch to multiple designers; designers self-initiating always stay primary owner and can optionally invite collaborators.
  const requestedIds = Array.isArray(task.assigneeIds) && task.assigneeIds.length > 0
    ? task.assigneeIds
    : task.assigneeId
      ? [task.assigneeId]
      : [];
  const rawAssigneeIds =
    req.user?.role === 'lead'
      ? requestedIds
      : [req.user.id, ...requestedIds.filter((id) => id && id !== req.user.id)];
  const checked = validateActiveAssignees(rawAssigneeIds, req.user.id);
  if (checked.error) {
    return res.status(400).json({ error: checked.error });
  }
  const status = VALID_TASK_STATUSES.has(task.status) ? task.status : 'in_progress';
  const stage = VALID_TASK_STAGES.has(task.stage) ? task.stage : 'lineart';
  const exists = db.prepare('SELECT id FROM tasks WHERE id = ?').get(task.id);
  if (exists) {
    return res.status(409).json({ error: '项目编号已存在，请刷新后重试' });
  }
  const cleanTask = {
    ...task,
    assigneeId: checked.primaryId,
    assigneeIds: checked.assigneeIds,
    ownerGroup:
      (typeof task.ownerGroup === 'string' && task.ownerGroup.trim()) ||
      getUserGroupById(checked.primaryId) ||
      req.user.group ||
      '文创综合组',
    visibilityScope: VALID_VISIBILITY_SCOPES.has(task.visibilityScope)
      ? task.visibilityScope
      : task.authScope === 'enterprise_shared'
        ? 'public_shared'
        : 'group_shared',
    status,
    stage,
    _rev: 1,
  };
  db.prepare(
    `INSERT INTO tasks (id, assignee_id, status, stage, payload_json, updated_at)
     VALUES (?, ?, ?, ?, ?, datetime('now', 'localtime'))`
  ).run(cleanTask.id, cleanTask.assigneeId, status, stage, JSON.stringify(cleanTask));
  res.json({ task: cleanTask });
});

app.put('/api/tasks/:id', requireAuth, requireNonReviewer, (req, res) => {
  const existing = db.prepare('SELECT * FROM tasks WHERE id = ? AND deleted_at IS NULL').get(req.params.id);
  if (!existing) return res.status(404).json({ error: '项目不存在或已移入回收站' });
  if (req.user.role !== 'lead' && !isUserAssignedToTask(req.user.id, existing)) {
    return res.status(403).json({ error: '无权限修改他人负责的项目' });
  }
  const prevPayload = normalizeTaskAssignees(JSON.parse(existing.payload_json), existing.assignee_id);
  const currentRev = Number(prevPayload._rev || 0);
  const isDifferentUser =
    prevPayload._lastUpdatedBy && prevPayload._lastUpdatedBy !== req.user.id;
  if (req.body?._rev !== undefined && Number(req.body._rev) < currentRev && isDifferentUser) {
    return res.status(409).json({
      error: '该项目刚刚已被其他同事更新，请刷新最新方案后再保存，避免覆盖他人改动',
      latestTask: prevPayload,
    });
  }

  let nextAssigneeIds = prevPayload.assigneeIds || [existing.assignee_id];
  let lockedAssigneeId = existing.assignee_id;
  if (req.user.role === 'lead') {
    const incomingIds =
      Array.isArray(req.body?.assigneeIds) && req.body.assigneeIds.length > 0
        ? req.body.assigneeIds
        : req.body?.assigneeId
          ? [req.body.assigneeId]
          : nextAssigneeIds;
    const checked = validateActiveAssignees(incomingIds, existing.assignee_id);
    if (checked.error) {
      return res.status(400).json({ error: checked.error });
    }
    nextAssigneeIds = checked.assigneeIds;
    lockedAssigneeId = checked.primaryId;
  }

  const nextStatus = VALID_TASK_STATUSES.has(req.body?.status) ? req.body.status : existing.status;
  const nextStage = VALID_TASK_STAGES.has(req.body?.stage) ? req.body.stage : existing.stage;
  const nextVisibilityScope = VALID_VISIBILITY_SCOPES.has(req.body?.visibilityScope)
    ? req.body.visibilityScope
    : getTaskVisibilityScope(prevPayload);
  const nextOwnerGroup =
    (typeof req.body?.ownerGroup === 'string' && req.body.ownerGroup.trim()) ||
    prevPayload.ownerGroup ||
    getUserGroupById(lockedAssigneeId) ||
    '文创综合组';
  const task = {
    ...prevPayload,
    ...req.body,
    id: req.params.id,
    assigneeId: lockedAssigneeId,
    assigneeIds: nextAssigneeIds,
    ownerGroup: nextOwnerGroup,
    visibilityScope: nextVisibilityScope,
    status: nextStatus,
    stage: nextStage,
    _rev: currentRev + 1,
    _lastUpdatedBy: req.user.id,
  };
  // Automatically snapshot previous project state before saving (skip redundant snapshot if rollback/no-op)
  const prevComparable = { ...prevPayload, _rev: 0, _lastUpdatedBy: '' };
  const nextComparable = { ...task, _rev: 0, _lastUpdatedBy: '' };
  if (JSON.stringify(prevComparable) !== JSON.stringify(nextComparable)) {
    saveTaskSnapshot(req.params.id, req.user, inferSnapshotAction(prevPayload, req.body), prevPayload);
  }
  db.prepare(
    `UPDATE tasks
     SET assignee_id = ?, status = ?, stage = ?, payload_json = ?, updated_at = datetime('now', 'localtime')
     WHERE id = ?`
  ).run(lockedAssigneeId, nextStatus, nextStage, JSON.stringify(task), req.params.id);
  res.json({ task });
});

app.post('/api/tasks/:id/reassign', requireAuth, requireLead, (req, res) => {
  const { assigneeId, assigneeIds } = req.body || {};
  const existing = db.prepare('SELECT * FROM tasks WHERE id = ? AND deleted_at IS NULL').get(req.params.id);
  if (!existing) return res.status(404).json({ error: '项目不存在或已移入回收站' });
  const checked = validateActiveAssignees(assigneeIds, assigneeId);
  if (checked.error) {
    return res.status(400).json({ error: checked.error });
  }
  const prevPayload = JSON.parse(existing.payload_json);
  const task = {
    ...prevPayload,
    assigneeId: checked.primaryId,
    assigneeIds: checked.assigneeIds,
    ownerGroup: getUserGroupById(checked.primaryId) || prevPayload.ownerGroup || '文创综合组',
    visibilityScope: getTaskVisibilityScope(prevPayload),
    _rev: Number(prevPayload._rev || 0) + 1,
  };
  db.prepare(
    `UPDATE tasks SET assignee_id = ?, payload_json = ?, updated_at = datetime('now', 'localtime') WHERE id = ?`
  ).run(checked.primaryId, JSON.stringify(task), req.params.id);
  res.json({ task });
});

// ==================== NOTIFICATIONS, DEADLINED ANNOTATIONS & DESIGNER REVERSE FEEDBACK ====================
app.get('/api/notifications/stream', requireAuth, (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders?.();
  const uid = req.user.id;
  let set = userNotificationSseClients.get(uid);
  if (!set) {
    set = new Set();
    userNotificationSseClients.set(uid, set);
  }
  set.add(res);
  res.write(`event: connected\ndata: ${JSON.stringify({ userId: uid })}\n\n`);
  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(heartbeat);
    }
  }, 20_000);
  req.on('close', () => {
    clearInterval(heartbeat);
    const s = userNotificationSseClients.get(uid);
    if (s) {
      s.delete(res);
      if (s.size === 0) userNotificationSseClients.delete(uid);
    }
  });
});

app.get('/api/notifications', requireAuth, (req, res) => {
  const userNameMap = new Map(db.prepare('SELECT id, name FROM users').all().map((u) => [u.id, u.name]));
  const inboxRows = db
    .prepare('SELECT * FROM notifications WHERE recipient_id = ? ORDER BY is_read ASC, created_at DESC LIMIT 60')
    .all(req.user.id);
  const sentRows = db
    .prepare('SELECT * FROM notifications WHERE sender_id = ? ORDER BY created_at DESC LIMIT 40')
    .all(req.user.id);
  const inbox = inboxRows.map((r) => rowToNotification(r, userNameMap));
  const sent = sentRows.map((r) => rowToNotification(r, userNameMap));
  const unreadCount = inbox.filter((n) => !n.isRead).length;
  res.json({ inbox, sent, unreadCount });
});

app.post('/api/notifications', requireAuth, (req, res) => {
  const body = req.body || {};
  const taskId = String(body.taskId || '').trim();
  const content = String(body.content || '').trim();
  if (!taskId || !content) {
    return res.status(400).json({ error: '缺少关联项目或反馈内容' });
  }
  const existingTask = db
    .prepare('SELECT id, assignee_id, payload_json FROM tasks WHERE id = ? AND deleted_at IS NULL')
    .get(taskId);
  if (!existingTask) return res.status(404).json({ error: '关联项目不存在' });
  const accessErr = assertTaskAccess(req, existingTask, 'view');
  if (accessErr) return res.status(403).json({ error: accessErr });

  const taskPayload = JSON.parse(existingTask.payload_json || '{}');
  const taskTitle = String(body.taskTitle || taskPayload.title || '').slice(0, 80);
  const kind =
    body.kind === 'designer_feedback' || body.kind === 'feedback_reply' ? body.kind : 'pin_comment';
  const category = String(body.category || (kind === 'designer_feedback' ? '设计反馈' : '画布批注')).slice(0, 40);
  const dueAt = String(body.dueAt || '').trim().slice(0, 32);
  const priority = body.priority === '高' ? '高' : '普通';
  const nodeId = String(body.nodeId || '').slice(0, 80);
  const pinId = String(body.pinId || '').slice(0, 80);

  // Determine recipients:
  // - designer_feedback -> all active supervisors (role === 'lead')
  // - pin_comment -> all assigned designers on the project (plus leads if a reviewer/designer pinned)
  let recipientIds = [];
  if (Array.isArray(body.recipientIds) && body.recipientIds.length > 0) {
    recipientIds = body.recipientIds.filter((id) => typeof id === 'string' && id && id !== req.user.id);
  } else if (kind === 'designer_feedback') {
    const leads = db.prepare("SELECT id FROM users WHERE role = 'lead' AND status = 'active'").all();
    recipientIds = leads.map((u) => u.id).filter((id) => id !== req.user.id);
  } else {
    const assignees = getTaskAssigneeIds(existingTask);
    recipientIds = assignees.filter((id) => id !== req.user.id);
    if (recipientIds.length === 0) {
      const leads = db.prepare("SELECT id FROM users WHERE role = 'lead' AND status = 'active'").all();
      recipientIds = leads.map((u) => u.id).filter((id) => id !== req.user.id);
    }
  }
  recipientIds = Array.from(new Set(recipientIds));
  if (recipientIds.length === 0) {
    return res.json({ ok: true, created: [], recipientCount: 0 });
  }

  const userNameMap = new Map(db.prepare('SELECT id, name FROM users').all().map((u) => [u.id, u.name]));
  const insertStmt = db.prepare(`
    INSERT INTO notifications (
      id, task_id, task_title, recipient_id, sender_id, sender_name, sender_role,
      kind, category, content, due_at, priority, node_id, pin_id, is_read, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'open', datetime('now', 'localtime'))
  `);
  const created = [];
  for (const rid of recipientIds) {
    const id = `ntf-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    insertStmt.run(
      id,
      taskId,
      taskTitle,
      rid,
      req.user.id,
      req.user.name || '同事',
      req.user.role || 'designer',
      kind,
      category,
      content.slice(0, 600),
      dueAt,
      priority,
      nodeId,
      pinId
    );
    const row = db.prepare('SELECT * FROM notifications WHERE id = ?').get(id);
    const dto = rowToNotification(row, userNameMap);
    created.push(dto);
    broadcastUserNotification(rid, 'notification', dto);
  }
  res.json({ ok: true, created, recipientCount: created.length });
});

app.patch('/api/notifications/:id/read', requireAuth, (req, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND recipient_id = ?').run(req.params.id, req.user.id);
  res.json({ ok: true });
});

app.post('/api/notifications/read-all', requireAuth, (req, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE recipient_id = ?').run(req.user.id);
  res.json({ ok: true });
});

app.post('/api/notifications/:id/reply', requireAuth, (req, res) => {
  const existing = db
    .prepare('SELECT * FROM notifications WHERE id = ? AND (recipient_id = ? OR sender_id = ?)')
    .get(req.params.id, req.user.id, req.user.id);
  if (!existing) return res.status(404).json({ error: '消息不存在或无权限操作' });
  const replyText = String(req.body?.replyText || '').trim().slice(0, 500);
  if (!replyText) return res.status(400).json({ error: '请填写回复内容' });
  const resolve = req.body?.resolve !== false;
  const nextStatus = resolve ? 'resolved' : 'open';
  db.prepare(
    `UPDATE notifications
     SET is_read = 1, status = ?, reply_text = ?, replied_by = ?, replied_at = datetime('now', 'localtime')
     WHERE id = ?`
  ).run(nextStatus, replyText, req.user.name || '同事', req.params.id);

  // Send reverse pop-up notification back to the original sender so both sides close the loop!
  const targetRecipient = existing.sender_id === req.user.id ? existing.recipient_id : existing.sender_id;
  const userNameMap = new Map(db.prepare('SELECT id, name FROM users').all().map((u) => [u.id, u.name]));
  if (targetRecipient && targetRecipient !== req.user.id) {
    const revId = `ntf-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    db.prepare(`
      INSERT INTO notifications (
        id, task_id, task_title, recipient_id, sender_id, sender_name, sender_role,
        kind, category, content, due_at, priority, node_id, pin_id, is_read, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'feedback_reply', ?, ?, ?, '普通', ?, ?, 0, 'open', datetime('now', 'localtime'))
    `).run(
      revId,
      existing.task_id,
      existing.task_title || '',
      targetRecipient,
      req.user.id,
      req.user.name || '同事',
      req.user.role || 'designer',
      req.user.role === 'lead' ? '主管已回复' : '设计师反向反馈',
      replyText,
      existing.due_at || '',
      existing.node_id || '',
      existing.pin_id || ''
    );
    const revRow = db.prepare('SELECT * FROM notifications WHERE id = ?').get(revId);
    broadcastUserNotification(targetRecipient, 'notification', rowToNotification(revRow, userNameMap));
  }
  const updated = db.prepare('SELECT * FROM notifications WHERE id = ?').get(req.params.id);
  res.json({ ok: true, notification: rowToNotification(updated, userNameMap) });
});

app.delete('/api/tasks/:id', requireAuth, requireLead, (req, res) => {
  // Soft delete into Recycle Bin — NEVER lose a project by accident!
  db.prepare(
    `UPDATE tasks SET deleted_at = datetime('now', 'localtime'), deleted_by = ? WHERE id = ? AND deleted_at IS NULL`
  ).run(req.user.name || '设计主管', req.params.id);
  res.json({ ok: true, softDeleted: true });
});

// ==================== KNOWLEDGE BASE CRUD ====================
// External Public Museum Open-Access Artifact Search (with verified source URLs for human review)
const ZH_TO_MUSEUM_EN = [
  ['博山炉', 'boshan incense burner'],
  ['香炉', 'chinese incense burner'],
  ['青花瓷', 'blue and white porcelain'],
  ['青花', 'blue and white porcelain'],
  ['青瓷', 'chinese celadon'],
  ['汝窑', 'ru ware celadon'],
  ['越窑', 'yue ware celadon'],
  ['青铜器', 'chinese bronze'],
  ['青铜', 'chinese bronze'],
  ['错金', 'inlaid gold bronze'],
  ['鎏金', 'gilt bronze'],
  ['唐三彩', 'sancai tang'],
  ['玉器', 'chinese jade'],
  ['玉佩', 'chinese jade pendant'],
  ['良渚', 'liangzhu jade'],
  ['漆器', 'chinese lacquer'],
  ['景泰蓝', 'chinese cloisonne'],
  ['掐丝珐琅', 'chinese cloisonne'],
  ['珐琅', 'cloisonne enamel'],
  ['茶具', 'chinese teapot tea bowl'],
  ['茶壶', 'chinese teapot'],
  ['龙纹', 'chinese dragon'],
  ['行龙', 'chinese dragon'],
  ['凤纹', 'chinese phoenix'],
  ['铜镜', 'chinese bronze mirror'],
  ['金银器', 'chinese gold silver'],
  ['发簪', 'chinese hairpin'],
  ['胸针', 'brooch'],
  ['敦煌', 'dunhuang'],
  ['敦煌飞天', 'dunhuang apsara'],
  ['佛像', 'chinese buddhist sculpture'],
  ['花瓶', 'chinese vase'],
  ['葫芦', 'chinese gourd vase'],
  ['书画', 'chinese painting'],
  ['山水', 'chinese landscape painting'],
  ['屏风', 'chinese folding screen'],
  ['印章', 'chinese seal'],
  ['竹雕', 'chinese bamboo carving'],
  ['瓷器', 'chinese porcelain'],
  ['陶器', 'chinese pottery'],
  ['丝绸', 'chinese silk'],
  ['织锦', 'chinese brocade'],
];

const OFFICIAL_MUSEUM_PORTALS = [
  { name: '故宫博物院 · 数字文物库', url: 'https://digicol.dpm.org.cn/', region: '国内官方', note: '10 万+ 馆藏高清文物，支持按分类/朝代检索' },
  { name: '中国国家博物馆 · 馆藏精品', url: 'https://www.chnmuseum.cn/zp/zpml/', region: '国内官方', note: '国博官方文物目录与图文说明' },
  { name: '数字敦煌 · 资源库', url: 'https://www.e-dunhuang.com/', region: '国内官方', note: '敦煌莫高窟壁画与彩塑纹样参考' },
  { name: '上海博物馆 · 典藏珍品', url: 'https://www.shanghaimuseum.net/mu/frontend/pg/collection/index', region: '国内官方', note: '青铜/陶瓷/书画高清典藏' },
  { name: '克利夫兰艺术博物馆 (CC0)', url: 'https://www.clevelandart.org/art/collection/search', region: '公开开源', note: 'CC0 公有领域，支持本页直连检索' },
  { name: '大都会艺术博物馆 (CC0)', url: 'https://www.metmuseum.org/art/collection', region: '公开开源', note: 'CC0 公有领域，支持本页直连检索' },
];

function translateMuseumQuery(q) {
  let out = String(q || '').trim();
  const hasCjk = /[\u4e00-\u9fff]/.test(out);
  if (!hasCjk) return out || 'chinese bronze';
  const hits = [];
  for (const [zh, en] of ZH_TO_MUSEUM_EN) {
    if (out.includes(zh)) hits.push(en);
  }
  if (hits.length > 0) return hits.slice(0, 2).join(' ');
  return `chinese art ${out}`;
}

app.get('/api/knowledge/external-search', requireAuth, async (req, res) => {
  const rawQuery = String(req.query.q || '').trim();
  if (!rawQuery) {
    return res.json({ items: [], translatedQuery: '', portals: OFFICIAL_MUSEUM_PORTALS });
  }
  const translatedQuery = translateMuseumQuery(rawQuery);
  const items = [];
  let warning = '';

  const fetchWithTimeout = async (url, ms = 7500) => {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), ms);
    try {
      const r = await fetch(url, {
        headers: { 'User-Agent': 'BoyunCulturalDesignPlatform/1.0' },
        signal: ctrl.signal,
      });
      if (!r.ok) return null;
      return await r.json();
    } catch {
      return null;
    } finally {
      clearTimeout(t);
    }
  };

  try {
    const cmaUrl = `https://openaccess-api.clevelandart.org/api/artworks/?q=${encodeURIComponent(translatedQuery)}&has_image=1&cc0&limit=10`;
    const metUrl = `https://collectionapi.metmuseum.org/public/collection/v1.1/search?hasImages=true&isPublicDomain=true&q=${encodeURIComponent(translatedQuery)}`;
    const [cmaData, metData] = await Promise.all([fetchWithTimeout(cmaUrl, 7500), fetchWithTimeout(metUrl, 6500)]);

    if (Array.isArray(cmaData?.data)) {
      for (const art of cmaData.data) {
        const webImg = art?.images?.web?.url || art?.images?.print?.url || '';
        if (!webImg) continue;
        items.push({
          id: `ext-cma-${art.id}`,
          title: String(art.title || '未命名馆藏'),
          museum: '克利夫兰艺术博物馆 (Cleveland Museum of Art)',
          dynasty: String(art.creation_date || (Array.isArray(art.culture) ? art.culture[0] : '') || '历史馆藏'),
          category: String(art.type || art.department || '文物素材'),
          medium: String(art.technique || ''),
          image: webImg,
          sourceUrl: art.url || `https://www.clevelandart.org/art/${art.accession_number || art.id}`,
          sourceLabel: 'Cleveland Museum of Art Open Access',
          license: 'CC0 公开馆藏（入库/商用前仍须人工核验）',
        });
      }
    }

    if (Array.isArray(metData?.objectIDs) && metData.objectIDs.length > 0) {
      const topIds = metData.objectIDs.slice(0, 6);
      const details = await Promise.all(
        topIds.map((oid) =>
          fetchWithTimeout(`https://collectionapi.metmuseum.org/public/collection/v1/objects/${oid}`, 4500)
        )
      );
      for (const obj of details) {
        const img = obj?.primaryImageSmall || obj?.primaryImage || '';
        if (!img) continue;
        items.push({
          id: `ext-met-${obj.objectID}`,
          title: String(obj.title || '未命名馆藏'),
          museum: '大都会艺术博物馆 (The Met)',
          dynasty: String(obj.dynasty || obj.objectDate || obj.culture || '历史馆藏'),
          category: String(obj.classification || obj.objectName || '文物素材'),
          medium: String(obj.medium || ''),
          image: img,
          sourceUrl: obj.objectURL || `https://www.metmuseum.org/art/collection/search/${obj.objectID}`,
          sourceLabel: 'The Met Open Access',
          license: 'CC0 公有领域（入库/商用前仍须人工核验）',
        });
      }
    }

    if (items.length === 0) {
      warning = '未从公开开源馆藏接口匹配到图片（或当前网络暂无法直连海外接口）。你可以换用关键词（如「青铜器」「青瓷」「博山炉」「龙纹」），或直接使用下方国内官方数字文物库入口下载后，点「上传外部成品」并填入来源网址留痕。';
    }
  } catch {
    warning = '外部公开馆藏检索暂不可达，请使用下方国内官方数字文物库入口查找并手动上传留痕。';
  }

  res.json({
    items: items.slice(0, 16),
    translatedQuery,
    warning,
    portals: OFFICIAL_MUSEUM_PORTALS,
  });
});

app.post('/api/knowledge/import-external-image', requireAuth, requireNonReviewer, async (req, res) => {
  const { imageUrl = '' } = req.body || {};
  if (!imageUrl || !/^https?:\/\//i.test(String(imageUrl).trim())) {
    return res.status(400).json({ error: '请提供有效的外部图片网址（http/https）' });
  }
  try {
    const safe = await assertSafeOutboundUrlResolved(String(imageUrl).trim());
    const localUrl = await downloadRemoteImageToUploads(safe, 'extmuseum');
    res.json({ url: localUrl });
  } catch (err) {
    res.status(400).json({ error: err?.message || '外部图片拉取失败，请检查网址是否可公开访问' });
  }
});

app.get('/api/knowledge', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT payload_json FROM knowledge_assets ORDER BY rowid DESC').all();
  const all = rows.map((r) => JSON.parse(r.payload_json));
  const myMuseums = req.user.role === 'lead' ? null : getMyMuseums(req.user.id);
  const visible = all.filter((a) => canAccessKnowledge(req.user, a, myMuseums));

  if (req.query.review === 'pending' && req.user.role !== 'lead') {
    return res.status(403).json({ error: '仅设计主管可查看待审核条目' });
  }
  // Optional server-side filtering (?q=&type=&museum=&category=&dynasty=&scope=&tag=)
  const q = String(req.query.q || '').trim().toLowerCase();
  const type = String(req.query.type || '').trim();
  const museum = String(req.query.museum || '').trim();
  const category = String(req.query.category || '').trim();
  const dynasty = String(req.query.dynasty || '').trim();
  const scope = String(req.query.scope || '').trim();
  const tag = String(req.query.tag || '').trim();

  const filtered = visible.filter((a) => {
    if (req.query.review === 'pending' && a.pendingEnterpriseReview !== true) return false;
    if (type && type !== 'all' && a.type !== type) return false;
    if (museum && museum !== 'all' && a.museum !== museum) return false;
    if (category && category !== 'all' && a.category !== category) return false;
    if (dynasty && dynasty !== 'all' && (a.dynasty || '') !== dynasty) return false;
    if (scope && scope !== 'all' && a.scope !== scope) return false;
    if (tag && tag !== 'all' && !(Array.isArray(a.tags) && a.tags.includes(tag))) return false;
    if (q) {
      const hay = `${a.title || ''} ${a.museum || ''} ${a.dynasty || ''} ${a.category || ''} ${(a.tags || []).join(' ')} ${a.designPhilosophy || ''} ${a.prompt || ''} ${a.applicableScene || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  res.json({ pendingCount: countPendingReviews(req.user), assets: filtered, totalCount: all.length, matchedCount: filtered.length });
});

app.post('/api/knowledge', requireAuth, requireNonReviewer, (req, res) => {
  const raw = req.body;
  if (!raw?.id || !raw?.title) {
    return res.status(400).json({ error: '缺少必要知识资产字段' });
  }
  const exists = db.prepare('SELECT id FROM knowledge_assets WHERE id = ?').get(raw.id);
  if (exists) {
    return res.status(409).json({ error: '该知识资产编号已存在' });
  }
  // Prevent identity spoofing: non-lead authors/departments are always derived from authenticated session
  const lockedAuthor = req.user.role === 'lead' ? raw.author || req.user.name : req.user.name;
  const lockedDept = req.user.role === 'lead' ? raw.department || req.user.group : req.user.group;
  const validScopes = new Set(['personal', 'department', 'enterprise', 'restricted']);
  const requestedScope = validScopes.has(raw.scope) ? raw.scope : 'department';
  // Unconfirmed non-lead submissions cannot auto-publish to the enterprise-wide library
  const needsReview = req.user.role !== 'lead' && requestedScope === 'enterprise';
  const lockedScope = needsReview ? (lockedDept ? 'department' : 'personal') : requestedScope;
  const asset = {
    ...raw,
    author: lockedAuthor,
    department: lockedDept,
    scope: lockedScope,
    pendingEnterpriseReview: needsReview ? true : false,
    reuseCount: 0,
  };
  db.prepare(
    `INSERT INTO knowledge_assets (id, scope, author, department, reuse_count, payload_json)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(asset.id, lockedScope, lockedAuthor, lockedDept, 0, JSON.stringify(asset));
  res.json({
    asset,
    notice: needsReview ? '已暂存至部门共享，并标记「待主管确认发布全员」' : undefined,
  });
});

app.put('/api/knowledge/:id', requireAuth, requireNonReviewer, (req, res) => {
  const existing = db.prepare('SELECT * FROM knowledge_assets WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: '知识条目不存在' });
  if (req.user.role !== 'lead' && existing.author !== req.user.name) {
    return res.status(403).json({ error: '仅作者或设计主管可修改该资产' });
  }
  const prev = JSON.parse(existing.payload_json);
  const validScopes = new Set(['personal', 'department', 'enterprise', 'restricted']);
  const requestedScope = validScopes.has(req.body?.scope) ? req.body.scope : existing.scope;
  const needsReview = req.user.role !== 'lead' && requestedScope === 'enterprise' && existing.scope !== 'enterprise';
  const nextScope = needsReview ? (existing.department ? 'department' : 'personal') : requestedScope;
  const asset = {
    ...prev,
    ...req.body,
    id: req.params.id,
    author: req.user.role === 'lead' ? req.body?.author || prev.author : existing.author,
    department: req.user.role === 'lead' ? req.body?.department || prev.department : existing.department,
    scope: nextScope,
    pendingEnterpriseReview:
      req.user.role === 'lead' && nextScope === 'enterprise'
        ? false
        : needsReview
          ? true
          : Boolean(prev.pendingEnterpriseReview && nextScope !== 'enterprise'),
  };
  db.prepare(
    `UPDATE knowledge_assets SET scope = ?, reuse_count = ?, payload_json = ? WHERE id = ?`
  ).run(nextScope, asset.reuseCount || 0, JSON.stringify(asset), req.params.id);
  res.json({
    asset,
    notice: needsReview ? '已保存为部门共享，并提交「待主管确认发布全员」' : undefined,
  });
});

app.post('/api/knowledge/:id/approve', requireAuth, requireLead, (req, res) => {
  const existing = db.prepare('SELECT * FROM knowledge_assets WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: '知识条目不存在' });
  const prev = JSON.parse(existing.payload_json);
  const asset = { ...prev, scope: 'enterprise', pendingEnterpriseReview: false };
  db.prepare('UPDATE knowledge_assets SET scope = ?, payload_json = ? WHERE id = ?').run(
    'enterprise',
    JSON.stringify(asset),
    req.params.id
  );
  res.json({ asset, pendingCount: countPendingReviews(req.user) });
});

app.post('/api/knowledge/:id/reuse', requireAuth, requireNonReviewer, (req, res) => {
  const existing = db.prepare('SELECT * FROM knowledge_assets WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: '知识条目不存在' });
  const asset = JSON.parse(existing.payload_json);
  const myMuseums = req.user.role === 'lead' ? null : getMyMuseums(req.user.id);
  if (!canAccessKnowledge(req.user, asset, myMuseums)) {
    return res.status(403).json({ error: '无权限访问或复用该保密知识资产' });
  }
  asset.reuseCount = (asset.reuseCount || 0) + 1;
  db.prepare('UPDATE knowledge_assets SET reuse_count = ?, payload_json = ? WHERE id = ?').run(
    asset.reuseCount,
    JSON.stringify(asset),
    req.params.id
  );
  res.json({ asset });
});

app.delete('/api/knowledge/:id', requireAuth, requireNonReviewer, (req, res) => {
  const existing = db.prepare('SELECT * FROM knowledge_assets WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: '知识条目不存在' });
  if (req.user.role !== 'lead' && existing.author !== req.user.name) {
    return res.status(403).json({ error: '仅作者或设计主管可删除该资产' });
  }
  db.prepare('DELETE FROM knowledge_assets WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// ==================== EMPLOYEES & GROUPS (LEAD ONLY) ====================
app.post('/api/employees', requireAuth, requireLead, (req, res) => {
  const u = req.body;
  if (!u?.name || !u?.email) return res.status(400).json({ error: '请填写姓名与登录账号' });
  const exists = db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(u.email.toLowerCase());
  if (exists) return res.status(409).json({ error: '该邮箱/账号已存在' });

  db.prepare('INSERT OR IGNORE INTO groups (name) VALUES (?)').run(u.group || '文创综合组');
  db.prepare(`
    INSERT INTO users (
      id, name, email, password_hash, role, status, phone, last_login_at,
      avatar_initials, group_name, specialty, software_json,
      active_tasks, completed_tasks, avg_lineart_hours, avg_deepen_hours, knowledge_contributions
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    u.id || `d-${Date.now()}`,
    u.name,
    u.email.toLowerCase(),
    hashPassword(u.password || '123456'),
    VALID_USER_ROLES.has(u.role) ? u.role : 'designer',
    u.status || 'active',
    u.phone || '',
    '尚未登录',
    u.avatarInitials || u.name.slice(0, 1),
    u.group || '文创综合组',
    u.specialty || '',
    JSON.stringify(u.software || ['Photoshop', 'Illustrator']),
    0,
    0,
    u.avgLineartHours || 0.8,
    u.avgDeepenHours || 2.4,
    0
  );
  const created = db.prepare('SELECT * FROM users WHERE lower(email) = ?').get(u.email.toLowerCase());
  res.json({ employee: rowToUser(created) });
});

app.put('/api/employees/:id', requireAuth, requireLead, (req, res) => {
  const u = req.body;
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: '员工不存在' });
  const normalizedEmail = String(u.email || '').trim().toLowerCase();
  const conflict = db
    .prepare('SELECT id FROM users WHERE lower(email) = ? AND id != ?')
    .get(normalizedEmail, req.params.id);
  if (conflict) return res.status(409).json({ error: '该邮箱/账号已被其他员工使用' });
  db.prepare('INSERT OR IGNORE INTO groups (name) VALUES (?)').run(u.group || existing.group_name);
  const nextStatus = u.status || existing.status;
  const nextRole = VALID_USER_ROLES.has(u.role) ? u.role : existing.role;
  db.prepare(`
    UPDATE users
    SET name = ?, email = ?, role = ?, status = ?, phone = ?, avatar_initials = ?,
        group_name = ?, specialty = ?, software_json = ?
    WHERE id = ?
  `).run(
    u.name,
    normalizedEmail,
    nextRole,
    nextStatus,
    u.phone || '',
    u.avatarInitials || u.name.slice(0, 1),
    u.group,
    u.specialty || '',
    JSON.stringify(u.software || ['Photoshop', 'Illustrator']),
    req.params.id
  );
  if (nextStatus === 'disabled' || nextRole !== existing.role) {
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(req.params.id);
  }
  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  res.json({ employee: rowToUser(updated) });
});

app.post('/api/employees/:id/reset-password', requireAuth, requireLead, (req, res) => {
  const existing = db.prepare('SELECT id FROM users WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: '员工不存在' });
  const { newPassword } = req.body || {};
  if (!newPassword || String(newPassword).trim().length < 6) {
    return res.status(400).json({ error: '新密码长度不能少于 6 位' });
  }
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
    hashPassword(String(newPassword).trim()),
    req.params.id
  );
  // Immediately invalidate all old sessions when password is reset
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(req.params.id);
  res.json({ ok: true });
});

app.post('/api/employees/:id/toggle-status', requireAuth, requireLead, (req, res) => {
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: '员工不存在' });
  if (existing.id === req.user.id) return res.status(400).json({ error: '不能停用当前登录账号' });
  const nextStatus = existing.status === 'active' ? 'disabled' : 'active';
  db.prepare('UPDATE users SET status = ? WHERE id = ?').run(nextStatus, req.params.id);
  if (nextStatus === 'disabled') {
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(req.params.id);
  }
  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  res.json({ employee: rowToUser(updated) });
});

app.delete('/api/employees/:id', requireAuth, requireLead, (req, res) => {
  if (req.params.id === req.user.id) return res.status(400).json({ error: '不能删除当前登录账号' });
  const allRows = db.prepare('SELECT assignee_id, payload_json FROM tasks WHERE deleted_at IS NULL').all();
  const ownedTasks = allRows.filter((r) => isUserAssignedToTask(req.params.id, r)).length;
  if (ownedTasks > 0) {
    return res.status(409).json({ error: `该员工名下或参与协作的项目仍有 ${ownedTasks} 个，请先调整分配后再删除` });
  }
  db.prepare('DELETE FROM users WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

app.post('/api/groups', requireAuth, requireLead, (req, res) => {
  const name = String(req.body?.name || '').trim();
  if (!name) return res.status(400).json({ error: '小组名称不能为空' });
  db.prepare('INSERT OR IGNORE INTO groups (name) VALUES (?)').run(name);
  const rows = db.prepare('SELECT name FROM groups ORDER BY rowid ASC').all();
  res.json({ groups: rows.map((r) => r.name) });
});

app.put('/api/groups/:oldName', requireAuth, requireLead, (req, res) => {
  const oldName = decodeURIComponent(req.params.oldName);
  const newName = String(req.body?.newName || '').trim();
  if (!newName) return res.status(400).json({ error: '新名称不能为空' });
  db.prepare('INSERT OR IGNORE INTO groups (name) VALUES (?)').run(newName);
  db.prepare('UPDATE users SET group_name = ? WHERE group_name = ?').run(newName, oldName);
  const kbRows = db.prepare('SELECT id, payload_json FROM knowledge_assets WHERE department = ?').all(oldName);
  for (const r of kbRows) {
    const obj = JSON.parse(r.payload_json);
    obj.department = newName;
    db.prepare('UPDATE knowledge_assets SET department = ?, payload_json = ? WHERE id = ?').run(
      newName,
      JSON.stringify(obj),
      r.id
    );
  }
  if (oldName !== newName) {
    db.prepare('DELETE FROM groups WHERE name = ?').run(oldName);
  }
  const rows = db.prepare('SELECT name FROM groups ORDER BY rowid ASC').all();
  res.json({ groups: rows.map((r) => r.name) });
});

app.delete('/api/groups/:name', requireAuth, requireLead, (req, res) => {
  const name = decodeURIComponent(req.params.name);
  const cnt = db.prepare('SELECT COUNT(*) AS cnt FROM users WHERE group_name = ?').get(name).cnt;
  if (cnt > 0) return res.status(409).json({ error: `该小组下仍有 ${cnt} 名成员，请先调整成员小组` });
  db.prepare('DELETE FROM groups WHERE name = ?').run(name);
  const rows = db.prepare('SELECT name FROM groups ORDER BY rowid ASC').all();
  res.json({ groups: rows.map((r) => r.name) });
});

// ==================== AI MODELS & AES-256 KEY VAULT ====================
app.get('/api/models', requireAuth, (req, res) => {
  const logs =
    req.user.role === 'lead'
      ? db.prepare('SELECT * FROM ai_call_logs ORDER BY rowid DESC LIMIT 30').all()
      : db
          .prepare('SELECT * FROM ai_call_logs WHERE user_id = ? ORDER BY rowid DESC LIMIT 30')
          .all(req.user.id);
  res.json({
    models: listModelsForUser(req.user.id, req.user.role),
    routingRules: getStageRouting(),
    callLogs: logs,
    metrics: getFullMetrics(),
  });
});

// Live available models list for the Workbench Model Switcher (auto-queries provider /models when API Key is connected!)
app.get('/api/models/available', requireAuth, async (req, res) => {
  const enabledModels = listModelsForUser(req.user.id, req.user.role).filter((m) => m.enabled);
  const BUILTIN_VARIANTS = {
    chatgpt: [
      { id: 'gpt-6.3-astra', label: 'GPT-6.3 Astra', tier: 'High', isNew: true },
      { id: 'gpt-6.2-sol', label: 'GPT-6.2 Sol', tier: 'Medium', isNew: false },
      { id: 'gpt-6-luna', label: 'GPT-6 Luna', tier: 'Low', isNew: false },
      { id: 'gpt-image-2.6-sunburst', label: 'GPT Image 2.6 Sunburst', tier: 'High', isNew: true },
      { id: 'gpt-image-2.6', label: 'GPT Image 2.6', tier: 'High', isNew: true },
      { id: 'gpt-image-2.6-flare', label: 'GPT Image 2.6 Flare', tier: 'Medium', isNew: false },
    ],
    liblib: [
      { id: 'liblib-flux-pro', label: 'Liblib Flux', tier: 'High', isNew: true },
      { id: 'liblib-lineart-v2', label: 'Liblib Lineart', tier: 'Medium', isNew: false },
    ],
    jimeng: [
      { id: 'doubao-seedream-4-5', label: '即梦 Seedream 4.5', tier: 'High', isNew: true },
      { id: 'doubao-seedream-4-0', label: '即梦 Seedream 4.0', tier: 'Medium', isNew: false },
    ],
    doubao: [
      { id: 'doubao-seed-2-0', label: '豆包 Seed 2.0', tier: 'High', isNew: true },
      { id: 'doubao-pro', label: '豆包 Pro', tier: 'Medium', isNew: false },
    ],
    roco: [
      { id: 'roco-jewelry-3d-v2', label: 'Roco-AI 3D', tier: 'High', isNew: false },
    ],
    gemini: [
      { id: 'gemini-4-neon', label: 'Gemini 4 Neon', tier: 'High', isNew: true },
      { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon', tier: 'Medium', isNew: false },
      { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen', tier: 'Medium', isNew: false },
    ],
    claude: [
      { id: 'claude-opus-5-5', label: 'Claude Opus 5.5', tier: 'High', isNew: true },
      { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', tier: 'Medium', isNew: false },
    ],
    deepseek: [
      { id: 'deepseek-v4-pro', label: 'DeepSeek V4 Pro', tier: 'High', isNew: true },
      { id: 'deepseek-flash', label: 'DeepSeek Flash', tier: 'Medium', isNew: false },
    ],
    flux: [
      { id: 'flux-2-pro', label: 'Flux 2 Pro', tier: 'High', isNew: true },
    ],
    kling: [
      { id: 'kling-2-1', label: '可灵 Kling 2.1', tier: 'High', isNew: true },
    ],
    wanxiang: [
      { id: 'wanx-2-5', label: '通义万相 2.5', tier: 'Medium', isNew: false },
    ],
  };

  // Extra mainstream frontier models always selectable in Workbench (routed via OpenAI-compatible/relay key if configured)
  const FRONTIER_CATALOG = [
    { providerId: 'gemini', providerName: 'Gemini', accentColor: '#1A73E8', modelVersion: 'gemini-4-neon', label: 'Gemini 4 Neon', tier: 'High', isNew: true },
    { providerId: 'gemini', providerName: 'Gemini', accentColor: '#1A73E8', modelVersion: 'gemini-4-carbon', label: 'Gemini 4 Carbon', tier: 'Medium', isNew: false },
    { providerId: 'gemini', providerName: 'Gemini', accentColor: '#1A73E8', modelVersion: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen', tier: 'Medium', isNew: false },
    { providerId: 'claude', providerName: 'Claude', accentColor: '#D97757', modelVersion: 'claude-opus-5-5', label: 'Claude Opus 5.5', tier: 'High', isNew: true },
    { providerId: 'claude', providerName: 'Claude', accentColor: '#D97757', modelVersion: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', tier: 'Medium', isNew: false },
    { providerId: 'deepseek', providerName: 'DeepSeek', accentColor: '#4D6BFE', modelVersion: 'deepseek-v4-pro', label: 'DeepSeek V4 Pro', tier: 'High', isNew: true },
    { providerId: 'deepseek', providerName: 'DeepSeek', accentColor: '#4D6BFE', modelVersion: 'deepseek-flash', label: 'DeepSeek Flash', tier: 'Medium', isNew: false },
    { providerId: 'flux', providerName: 'Flux', accentColor: '#1E293B', modelVersion: 'flux-2-pro', label: 'Flux 2 Pro', tier: 'High', isNew: true },
    { providerId: 'kling', providerName: '可灵', accentColor: '#0D9488', modelVersion: 'kling-2-1', label: '可灵 Kling 2.1', tier: 'High', isNew: true },
    { providerId: 'wanxiang', providerName: '通义万相', accentColor: '#615CED', modelVersion: 'wanx-2-5', label: '通义万相 2.5', tier: 'Medium', isNew: false },
  ];

  const results = await Promise.all(
    enabledModels.map(async (m) => {
      const resolved = resolveExecutionKey(req.user.id, m.id);
      const hasKey = Boolean(resolved?.activeKey);
      let liveIds = [];
      if (hasKey) {
        liveIds = await fetchProviderLiveModels({
          modelId: m.id,
          endpoint: resolved.endpoint,
          apiKey: resolved.activeKey,
          protocol: m.protocol,
        });
      }
      const configuredVer = resolved?.modelVersion?.trim() || m.apiConfig?.modelVersion?.trim();
      const items = [];
      const seen = new Set();

      // 1. Live models fetched from provider API when Key is configured (filter out internal/non-design models & rank flagship models first!)
      const isExcludedRelayModel = (mid) =>
        /codex-auto-review|whisper|tts|embedding|rerank|moderation|davinci|babbage|realtime|audio-preview/i.test(
          String(mid || '')
        );
      const rankLiveModel = (mid) => {
        const s = String(mid || '').toLowerCase();
        if (/gpt-6\.3|gpt-5\.4|gpt-5\.2|gpt-5(?!-mini)|claude-opus-5|claude-opus-4|gemini-4-neon|gemini-3/.test(s)) return 0;
        if (/gpt-image-2\.6|gpt-image-2|gpt-image-1\.5|gpt-image-1/.test(s)) return 1;
        if (/gpt-6|gpt-4\.1|gpt-4o|claude-sonnet|gemini-2\.5|deepseek-v|deepseek-r1|qwen3|qwen-max/.test(s)) return 2;
        if (/image|flux|seedream|wanx|dall/.test(s)) return 3;
        return 4;
      };
      const sortedLiveIds = [...liveIds]
        .filter((mid) => !isExcludedRelayModel(mid))
        .sort((a, b) => rankLiveModel(a) - rankLiveModel(b));

      for (const mid of sortedLiveIds) {
        if (seen.has(mid)) continue;
        seen.add(mid);
        items.push({
          providerId: m.id,
          providerName: m.name,
          monogram: m.monogram || m.shortName.slice(0, 3),
          accentColor: m.accentColor,
          modelVersion: mid,
          label: mid,
          tier: 'High',
          hasKey: true,
          keySource: resolved.keySource,
          isLive: true,
          isNew: /7\.|6\.|5\.5|5\.|4\.5|4|v4|v5|pro|flux|astra|neon/i.test(mid),
        });
      }

      // 2. Always honor a user-configured new modelVersion from Model Center even if provider doesn't expose /models
      const LEGACY_SEED_SLUGS = new Set(['doubao-seedream-3-0-t2i-250415', 'gpt-4o-mini', 'gpt-4o']);
      if (configuredVer && !seen.has(configuredVer) && !LEGACY_SEED_SLUGS.has(configuredVer)) {
        const builtinMatch = (BUILTIN_VARIANTS[m.id] || []).find((v) => v.id === configuredVer);
        if (!builtinMatch) {
          seen.add(configuredVer);
          items.unshift({
            providerId: m.id,
            providerName: m.name,
            monogram: m.monogram || m.shortName.slice(0, 3),
            accentColor: m.accentColor,
            modelVersion: configuredVer,
            label: configuredVer,
            tier: 'High',
            hasKey,
            keySource: resolved?.keySource || 'none',
            isLive: false,
            isNew: true,
          });
        }
      }

      // 3. Built-in clean model names when no live list returned
      if (liveIds.length === 0) {
        const defaults = BUILTIN_VARIANTS[m.id] || [
          { id: configuredVer || m.id, label: m.name, tier: 'Medium', isNew: false },
        ];
        for (const v of defaults) {
          if (seen.has(v.id)) continue;
          seen.add(v.id);
          items.push({
            providerId: m.id,
            providerName: m.name,
            monogram: m.monogram || m.shortName.slice(0, 3),
            accentColor: m.accentColor,
            modelVersion: v.id,
            label: v.label,
            tier: v.tier,
            hasKey,
            keySource: resolved?.keySource || 'none',
            isLive: false,
            isNew: v.isNew,
          });
        }
      }

      return {
        providerId: m.id,
        providerName: m.name,
        hasKey,
        liveCount: liveIds.length,
        items,
      };
    })
  );

  // Append mainstream frontier models for providers not yet explicitly added in Model Center
  const existingProviderIds = new Set(enabledModels.map((m) => m.id));
  const extraItems = FRONTIER_CATALOG.filter((fc) => !existingProviderIds.has(fc.providerId)).map(
    (fc) => ({
      ...fc,
      monogram: fc.providerName.slice(0, 2),
      hasKey: false,
      keySource: 'none',
      isLive: false,
    })
  );
  if (extraItems.length > 0) {
    results.push({
      providerId: 'frontier',
      providerName: '主流前沿模型',
      hasKey: false,
      liveCount: 0,
      items: extraItems,
    });
  }

  // Sort: providers with active Key first!
  results.sort((a, b) => Number(b.hasKey) - Number(a.hasKey));
  res.json({
    groups: results,
    items: results.flatMap((g) => g.items),
  });
});

app.post('/api/models', requireAuth, requireNonReviewer, (req, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim();
  const endpoint = String(b.endpoint || '').trim();
  if (!name) return res.status(400).json({ error: '模型名称不能为空' });
  if (!endpoint) return res.status(400).json({ error: '接口 Endpoint 不能为空' });

  const slug = String(b.id || `custom-${Date.now()}`)
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, '')
    .slice(0, 32) || `custom-${Date.now()}`;
  const exists = db.prepare('SELECT id FROM ai_models WHERE id = ?').get(slug);
  const id = exists ? `${slug}-${crypto.randomBytes(2).toString('hex')}` : slug;

  const isLeadUser = req.user.role === 'lead';
  const shortName = String(b.shortName || name).trim().slice(0, 14);
  const monogram = String(b.monogram || shortName.slice(0, 3)).trim();
  const protocol = b.protocol || 'openai_compat';
  const modelVersion = String(b.modelVersion || '').trim();
  const suppliedKey = String(b.personalApiKey || b.companyApiKey || '').trim();
  const suppliedSecret = String(b.personalSecretKey || b.companySecretKey || '').trim();

  const payload = {
    id,
    name,
    shortName,
    monogram,
    protocol,
    isCustom: true,
    ownerUserId: isLeadUser ? '' : req.user.id,
    createdByName: req.user.name,
    tagline: String(b.tagline || '自定义第三方 AI 引擎 · 支持随时切换与路由').trim(),
    billing: '',
    status: 'connected',
    bestFor: Array.isArray(b.bestFor) && b.bestFor.length > 0 ? b.bestFor : ['文生图', '对话优化'],
    autoRouteStages: [],
    accentColor: String(b.accentColor || '#135B56'),
    avgLatencySec: 6,
    pilotCallsThisWeek: 0,
    enabled: true,
    apiConfig: {
      keyMode: isLeadUser ? 'enterprise_pool' : 'personal_byok',
      keyPriority: isLeadUser ? 'company_first' : 'personal_first',
      endpoint,
      apiKey: '',
      secretKey: '',
      monthlyQuotaPerUser: Number(b.monthlyQuotaPerUser) || 200,
      modelVersion,
      timeoutSec: 60,
      disableTraining: true,
      lastTestedAt: suppliedKey ? (isLeadUser ? '已配置待检测' : '已绑个人 Key') : '待配置 Key',
      lastLatencyMs: 0,
    },
  };

  const companyKeyEnc = isLeadUser && suppliedKey ? encryptSecret(suppliedKey) : '';
  const companySecEnc = isLeadUser && suppliedSecret ? encryptSecret(suppliedSecret) : '';

  db.prepare(
    `INSERT INTO ai_models (id, enabled, company_api_key_enc, company_secret_enc, payload_json)
     VALUES (?, 1, ?, ?, ?)`
  ).run(id, companyKeyEnc, companySecEnc, JSON.stringify(payload));

  // Designer-added model stores key strictly inside that designer's isolated user_model_keys row
  if (!isLeadUser) {
    db.prepare(
      `INSERT INTO user_model_keys (
         user_id, model_id, personal_api_key_enc, personal_secret_enc,
         personal_workflow_id, personal_endpoint, personal_model_version, key_priority, updated_at
       ) VALUES (?, ?, ?, ?, '', ?, ?, 'personal_first', datetime('now', 'localtime'))`
    ).run(
      req.user.id,
      id,
      suppliedKey ? encryptSecret(suppliedKey) : '',
      suppliedSecret ? encryptSecret(suppliedSecret) : '',
      endpoint,
      modelVersion
    );
  }

  const models = listModelsForUser(req.user.id, req.user.role);
  res.status(201).json({
    models,
    created: models.find((m) => m.id === id) || payload,
  });
});

app.put('/api/models/routing', requireAuth, requireLead, (req, res) => {
  const rules = req.body?.rules;
  if (!Array.isArray(rules) || rules.length === 0) {
    return res.status(400).json({ error: '无效的路由规则列表' });
  }
  db.prepare(
    `INSERT INTO app_settings (key, value_json, updated_at)
     VALUES ('stage_routing', ?, datetime('now', 'localtime'))
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = datetime('now', 'localtime')`
  ).run(JSON.stringify(rules));
  res.json({ routingRules: rules });
});

app.delete('/api/models/:id', requireAuth, requireNonReviewer, (req, res) => {
  const modelId = req.params.id;
  const row = db.prepare('SELECT id, payload_json FROM ai_models WHERE id = ?').get(modelId);
  if (!row) return res.status(404).json({ error: '引擎不存在' });
  const existing = JSON.parse(row.payload_json || '{}');
  const isOwner = Boolean(existing.isCustom) && existing.ownerUserId === req.user.id;
  if (req.user.role !== 'lead' && !isOwner) {
    return res.status(403).json({ error: '仅可删除本人新增的自定义引擎，公司预置引擎请联系主管管理' });
  }
  const total = db.prepare('SELECT COUNT(*) AS cnt FROM ai_models').get().cnt;
  if (total <= 1) return res.status(400).json({ error: '至少保留 1 个可用模型引擎' });

  db.prepare('DELETE FROM ai_models WHERE id = ?').run(modelId);
  res.json({ models: listModelsForUser(req.user.id, req.user.role) });
});

app.patch('/api/models/:id/toggle', requireAuth, requireNonReviewer, (req, res) => {
  const row = db.prepare('SELECT enabled, payload_json FROM ai_models WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: '引擎不存在' });
  const existing = JSON.parse(row.payload_json || '{}');
  const isOwner = Boolean(existing.isCustom) && existing.ownerUserId === req.user.id;
  if (req.user.role !== 'lead' && !isOwner) {
    return res.status(403).json({ error: '公司共享引擎启停由主管统一管理，你可启停自己新增的模型引擎' });
  }
  db.prepare('UPDATE ai_models SET enabled = ?, updated_at = datetime(\'now\', \'localtime\') WHERE id = ?').run(
    row.enabled ? 0 : 1,
    req.params.id
  );
  res.json({ models: listModelsForUser(req.user.id, req.user.role) });
});

app.put('/api/models/:id/config', requireAuth, requireNonReviewer, (req, res) => {
  const modelId = req.params.id;
  const row = db.prepare('SELECT * FROM ai_models WHERE id = ?').get(modelId);
  if (!row) return res.status(404).json({ error: '引擎不存在' });

  const cfg = req.body || {};
  const existing = JSON.parse(row.payload_json);
  const isLeadUser = req.user.role === 'lead';
  const isOwner = Boolean(existing.isCustom) && existing.ownerUserId === req.user.id;

  // Company-level or owner custom engine base metadata & endpoint
  if (isLeadUser || isOwner) {
    const nextPayload = {
      ...existing,
      name: cfg.name ? String(cfg.name).trim() : existing.name,
      shortName: cfg.shortName ? String(cfg.shortName).trim() : existing.shortName,
      tagline: cfg.tagline !== undefined ? String(cfg.tagline).trim() : existing.tagline,
      monogram: cfg.monogram ? String(cfg.monogram).trim() : existing.monogram,
      accentColor: cfg.accentColor || existing.accentColor,
      protocol: cfg.protocol || existing.protocol,
      apiConfig: {
        ...existing.apiConfig,
        endpoint: cfg.endpoint ?? existing.apiConfig.endpoint,
        modelVersion: cfg.modelVersion ?? existing.apiConfig.modelVersion,
        workflowLineartId:
          typeof (cfg.workflowLineartId ?? existing.apiConfig.workflowLineartId) === 'string' &&
          String(cfg.workflowLineartId ?? existing.apiConfig.workflowLineartId).includes('@')
            ? ''
            : (cfg.workflowLineartId ?? existing.apiConfig.workflowLineartId),
        workflowDeepenId:
          typeof (cfg.workflowDeepenId ?? existing.apiConfig.workflowDeepenId) === 'string' &&
          String(cfg.workflowDeepenId ?? existing.apiConfig.workflowDeepenId).includes('@')
            ? ''
            : (cfg.workflowDeepenId ?? existing.apiConfig.workflowDeepenId),
        monthlyQuotaPerUser: isLeadUser
          ? (cfg.monthlyQuotaPerUser ?? existing.apiConfig.monthlyQuotaPerUser)
          : existing.apiConfig.monthlyQuotaPerUser,
        timeoutSec: cfg.timeoutSec ?? existing.apiConfig.timeoutSec,
        disableTraining: cfg.disableTraining ?? existing.apiConfig.disableTraining,
        lastTestedAt: cfg.lastTestedAt ?? existing.apiConfig.lastTestedAt,
        lastLatencyMs: cfg.lastLatencyMs ?? existing.apiConfig.lastLatencyMs,
        apiKey: '',
        secretKey: '',
      },
    };
    let nextCompanyKeyEnc = row.company_api_key_enc;
    let nextCompanySecretEnc = row.company_secret_enc;
    if (isLeadUser) {
      if (cfg.companyApiKey !== undefined && !String(cfg.companyApiKey).includes('••••')) {
        nextCompanyKeyEnc = encryptSecret(cfg.companyApiKey);
      }
      if (cfg.companySecretKey !== undefined && !String(cfg.companySecretKey).includes('••••')) {
        nextCompanySecretEnc = encryptSecret(cfg.companySecretKey);
      }
    }
    db.prepare(
      `UPDATE ai_models
       SET company_api_key_enc = ?, company_secret_enc = ?, payload_json = ?, updated_at = datetime('now', 'localtime')
       WHERE id = ?`
    ).run(nextCompanyKeyEnc, nextCompanySecretEnc, JSON.stringify(nextPayload), modelId);
  }

  // Personal BYOK, personal endpoint, personal modelVersion & priority (every user manages their own isolated row!)
  const uk = db
    .prepare('SELECT * FROM user_model_keys WHERE user_id = ? AND model_id = ?')
    .get(req.user.id, modelId);

  let nextPersonalKeyEnc = uk?.personal_api_key_enc || '';
  if (cfg.personalApiKey !== undefined && !String(cfg.personalApiKey).includes('••••')) {
    nextPersonalKeyEnc = encryptSecret(cfg.personalApiKey);
  }
  let nextPersonalSecretEnc = uk?.personal_secret_enc || '';
  if (cfg.personalSecretKey !== undefined && !String(cfg.personalSecretKey).includes('••••')) {
    nextPersonalSecretEnc = encryptSecret(cfg.personalSecretKey);
  }
  const rawNextWorkflow = cfg.personalWorkflowId ?? uk?.personal_workflow_id ?? '';
  const nextWorkflow = String(rawNextWorkflow).includes('@') ? '' : String(rawNextWorkflow);
  const nextPersonalEndpoint = isOwner && !isLeadUser
    ? String(cfg.endpoint ?? cfg.personalEndpoint ?? uk?.personal_endpoint ?? '').trim()
    : cfg.personalEndpoint !== undefined
      ? String(cfg.personalEndpoint).trim()
      : (uk?.personal_endpoint || '');
  const nextPersonalModelVersion = isOwner && !isLeadUser
    ? String(cfg.modelVersion ?? cfg.personalModelVersion ?? uk?.personal_model_version ?? '').trim()
    : cfg.personalModelVersion !== undefined
      ? String(cfg.personalModelVersion).trim()
      : (uk?.personal_model_version || '');
  const nextPriority = cfg.keyPriority ?? uk?.key_priority ?? (isOwner && !isLeadUser ? 'personal_first' : 'company_first');

  db.prepare(`
    INSERT INTO user_model_keys (
      user_id, model_id, personal_api_key_enc, personal_secret_enc,
      personal_workflow_id, personal_endpoint, personal_model_version, key_priority, updated_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now', 'localtime'))
    ON CONFLICT(user_id, model_id) DO UPDATE SET
      personal_api_key_enc = excluded.personal_api_key_enc,
      personal_secret_enc = excluded.personal_secret_enc,
      personal_workflow_id = excluded.personal_workflow_id,
      personal_endpoint = excluded.personal_endpoint,
      personal_model_version = excluded.personal_model_version,
      key_priority = excluded.key_priority,
      updated_at = datetime('now', 'localtime')
  `).run(
    req.user.id,
    modelId,
    nextPersonalKeyEnc,
    nextPersonalSecretEnc,
    nextWorkflow,
    nextPersonalEndpoint,
    nextPersonalModelVersion,
    nextPriority
  );

  res.json({ models: listModelsForUser(req.user.id, req.user.role) });
});

app.post('/api/models/:id/test', requireAuth, requireNonReviewer, async (req, res) => {
  const modelId = req.params.id;
  const resolved = resolveExecutionKey(req.user.id, modelId);
  if (!resolved) return res.status(404).json({ error: '引擎不存在' });

  const body = req.body || {};
  const hasExplicitKey = Boolean(
    body.apiKey && !String(body.apiKey).includes('••••') && !String(body.apiKey).includes('已配置')
  );
  const usingOwnKey = hasExplicitKey || resolved.keySource === 'personal';
  // Lead or a user testing with their own personal/explicit key can specify a custom endpoint;
  // never send a shared company pool key to a non-lead custom endpoint!
  const testEndpoint =
    (req.user.role === 'lead' || usingOwnKey) && body.endpoint
      ? String(body.endpoint).trim()
      : resolved.endpoint;
  const testKey = hasExplicitKey ? String(body.apiKey).trim() : resolved.activeKey;
  const testSecret =
    body.secretKey && !String(body.secretKey).includes('••••') && !String(body.secretKey).includes('已配置')
      ? String(body.secretKey).trim()
      : resolved.activeSecret;

  const result = await testProviderConnectivity({
    modelId,
    protocol: body.protocol || resolved.model?.protocol || resolved.model?.apiConfig?.protocol,
    endpoint: testEndpoint,
    apiKey: testKey,
    secretKey: testSecret,
    modelVersion: body.modelVersion || resolved.modelVersion,
  });

  if (result.ok) {
    const mRow = db.prepare('SELECT payload_json FROM ai_models WHERE id = ?').get(modelId);
    const obj = JSON.parse(mRow.payload_json);
    obj.apiConfig.lastTestedAt = nowLabel();
    obj.apiConfig.lastLatencyMs = result.latencyMs;
    db.prepare('UPDATE ai_models SET payload_json = ? WHERE id = ?').run(JSON.stringify(obj), modelId);
  }

  res.json(result);
});

// ==================== REAL AI GATEWAY EXECUTION ROUTES ====================

const activeAiByUser = new Map();
const inFlightAiDedup = new Map(); // fingerprint -> startedAt (ms)
const MAX_CONCURRENT_AI_PER_USER = 4;

function buildAiDedupFingerprint(req) {
  if (req.method !== 'POST') return '';
  // Skip conversational chat & status polling from duplicate-task lock
  if (req.path === '/chat' || req.path.startsWith('/video/status')) return '';
  const body = req.body || {};
  if (body.dedupKey && typeof body.dedupKey === 'string') {
    return `${req.user.id}:${req.path}:${body.dedupKey.trim().slice(0, 120)}`;
  }
  const src = String(
    body.sourceImageUrl || body.referenceImageUrl || body.imageUrl || ''
  ).slice(0, 140);
  const tag = String(body.styleTag || body.style || body.mode || '').slice(0, 48);
  const promptHash = crypto
    .createHash('sha1')
    .update(String(body.prompt || '').trim().slice(0, 400))
    .digest('hex')
    .slice(0, 12);
  const extraCount = Array.isArray(body.extraRefImageUrls) ? body.extraRefImageUrls.length : 0;
  return `${req.user.id}:${req.path}:${body.taskId || 'free'}:${body.modelId || 'auto'}:${src}:${tag}:${extraCount}:${promptHash}`;
}

// Enforce reviewer read-only guard, duplicate-task lock, per-user concurrency cap & live global concurrency across all /api/ai/* routes
app.use('/api/ai', requireAuth, (req, res, next) => {
  // Allow status polling GET requests without consuming concurrency or triggering dedup lock
  if (req.method === 'GET' && req.path.startsWith('/video/status')) {
    return next();
  }
  if (req.user?.role === 'reviewer') {
    return res.status(403).json({ error: '公司审核人员（只读批注）角色不可发起 AI 生成调用' });
  }
  const now = Date.now();
  for (const [k, ts] of inFlightAiDedup.entries()) {
    if (now - ts > 180000) inFlightAiDedup.delete(k);
  }
  const dedupKey = buildAiDedupFingerprint(req);
  if (dedupKey && inFlightAiDedup.has(dedupKey)) {
    return res.status(409).json({
      error: '相同任务正在生成中，已自动拦截重复提交，请等待当前结果返回',
      duplicate: true,
    });
  }
  const uid = req.user.id;
  const userInFlight = activeAiByUser.get(uid) || 0;
  if (userInFlight >= MAX_CONCURRENT_AI_PER_USER) {
    return res.status(429).json({
      error: `当前已有 ${userInFlight} 项 AI 任务正在队列中，请等待部分完成后再发起新任务`,
    });
  }
  if (dedupKey) inFlightAiDedup.set(dedupKey, now);
  activeAiByUser.set(uid, userInFlight + 1);
  aiConcurrency.active += 1;
  if (aiConcurrency.active > aiConcurrency.peak) aiConcurrency.peak = aiConcurrency.active;
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    if (dedupKey) inFlightAiDedup.delete(dedupKey);
    aiConcurrency.active = Math.max(0, aiConcurrency.active - 1);
    const cur = (activeAiByUser.get(uid) || 1) - 1;
    if (cur <= 0) activeAiByUser.delete(uid);
    else activeAiByUser.set(uid, cur);
  };
  res.on('finish', release);
  res.on('close', release);
  next();
});

// 0. Multimodal Vision Artifact Recognition & Auto-Fill Project Form
app.post('/api/ai/analyze-artifact', requireAuth, async (req, res) => {
  const { imageUrl = '', imageDataUrl = '', filename = '' } = req.body || {};
  const started = Date.now();
  let imgBuf = null;
  let mimeType = 'image/jpeg';

  if (imageDataUrl && String(imageDataUrl).startsWith('data:image/')) {
    const m = String(imageDataUrl).match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (m) {
      mimeType = m[1];
      imgBuf = Buffer.from(m[2], 'base64');
    }
  } else if (imageUrl) {
    imgBuf = readLocalAssetBuffer(imageUrl);
    if (String(imageUrl).toLowerCase().endsWith('.png')) mimeType = 'image/png';
    else if (String(imageUrl).toLowerCase().endsWith('.webp')) mimeType = 'image/webp';
  }

  if (!imgBuf) {
    return res.status(400).json({ error: '无法读取上传的图片，请重新上传后再试' });
  }

  // Pick best vision-capable configured provider (prefer chatgpt / gpt-6.3-astra, then doubao / custom openai_compat)
  const candidateIds = ['chatgpt', 'doubao', 'gemini', 'claude', 'deepseek'];
  let visionResolved = null;
  for (const cid of candidateIds) {
    const r = resolveExecutionKey(req.user.id, cid);
    if (r?.activeKey && r.model?.enabled) {
      visionResolved = r;
      break;
    }
  }
  if (!visionResolved) {
    const allModels = db.prepare('SELECT id FROM ai_models WHERE enabled = 1').all();
    for (const row of allModels) {
      const r = resolveExecutionKey(req.user.id, row.id);
      if (r?.activeKey) {
        visionResolved = r;
        break;
      }
    }
  }

  if (!visionResolved) {
    return res.status(400).json({ error: '尚未配置支持视觉识图的模型 Key，请先在「模型中心」接入后再试' });
  }

  try {
    const result = await executeLiveArtifactVision({
      resolved: visionResolved,
      imageBuffer: imgBuf,
      mimeType,
      filename,
    });
    const latencyMs = Date.now() - started;
    recordAiCallLog({
      userId: req.user.id,
      userName: req.user.name,
      taskId: '',
      taskTitle: result?.analysis?.title || filename || '文物识图建档',
      action: 'AI 识图自动填表',
      modelId: visionResolved.model.id,
      keySource: visionResolved.keySource || 'company',
      executionMode: 'live',
      status: 'success',
      latencyMs,
      promptSummary: `识图建档：${filename || imageUrl}`,
      errorMessage: '',
    });
    res.json({
      ok: true,
      analysis: result.analysis,
      modelUsed: result.modelUsed,
      latencyMs,
    });
  } catch (err) {
    const latencyMs = Date.now() - started;
    res.status(502).json({
      error: friendlyAiError(err, 'AI 识图识别失败，请稍后重试'),
      latencyMs,
    });
  }
});

// Helper: resolve an image-capable provider with a live API key (auto-borrows chatgpt/jimeng/liblib when user locked a text-only LLM like DeepSeek!)
function resolveImageProvider(userId, preferredModelId, preferredModelVersion) {
  const isTextOnlyModel = (res) => {
    const ver = String(res?.modelVersion || '').toLowerCase();
    const ep = String(res?.endpoint || '').toLowerCase();
    return /deepseek/.test(ver) || /deepseek/.test(ep);
  };
  const first = resolveExecutionKey(userId, preferredModelId);
  if (first?.activeKey && !isTextOnlyModel({ ...first, modelVersion: preferredModelVersion || first.modelVersion })) {
    return preferredModelVersion ? { ...first, modelVersion: preferredModelVersion } : first;
  }
  const fallbackOrder = ['chatgpt', 'jimeng', 'liblib', 'doubao', 'roco'];
  for (const pid of fallbackOrder) {
    const cand = resolveExecutionKey(userId, pid);
    if (cand?.model?.enabled && cand?.activeKey && !isTextOnlyModel(cand)) {
      return pid === 'chatgpt' ? { ...cand, modelVersion: 'gpt-image-2.6' } : cand;
    }
  }
  return first && preferredModelVersion ? { ...first, modelVersion: preferredModelVersion } : first;
}

// Helper: resolve a multimodal Vision-capable LLM provider (prefers chatgpt / gpt-6.3-astra)
function resolveVisionLlmProvider(userId, preferredModelId, preferredModelVersion) {
  const isNonVision = (ver, ep) => /deepseek|image|dall|flux|seedream/i.test(`${ver || ''} ${ep || ''}`);
  const first = resolveExecutionKey(userId, preferredModelId);
  const firstVer = preferredModelVersion || first?.modelVersion || '';
  if (first?.activeKey && !isNonVision(firstVer, first.endpoint)) {
    return { ...first, modelVersion: firstVer };
  }
  for (const pid of ['chatgpt', 'doubao', 'jimeng']) {
    const cand = resolveExecutionKey(userId, pid);
    if (cand?.model?.enabled && cand?.activeKey && !isNonVision(cand.modelVersion, cand.endpoint)) {
      return pid === 'chatgpt' ? { ...cand, modelVersion: 'gpt-6.3-astra' } : cand;
    }
  }
  if (first?.activeKey) return preferredModelVersion ? { ...first, modelVersion: preferredModelVersion } : first;
  for (const pid of ['chatgpt', 'doubao', 'jimeng']) {
    const cand = resolveExecutionKey(userId, pid);
    if (cand?.model?.enabled && cand?.activeKey) return cand;
  }
  return first;
}

// 0.5 True Multimodal Design Agent Orchestrator (actually SEES canvas image & understands real human language!)
app.post('/api/ai/orchestrate', requireAuth, async (req, res) => {
  const {
    taskId,
    taskTitle = '',
    museum = '',
    artifactName = '',
    dynasty = '',
    category = '',
    materials = [],
    constraints = '',
    colorPalette = [],
    immutableElements = [],
    activeImageUrl = '',
    activeTabTitle = '',
    hasMasterImage = false,
    selectedPartName = '',
    knowledgeRefTitle = '',
    knowledgeRefPrompt = '',
    workflowStepIndex = null,
    messages = [],
    modelId = 'chatgpt',
    modelVersion,
  } = req.body || {};

  const started = Date.now();
  if (taskId) {
    const taskRow = db.prepare('SELECT * FROM tasks WHERE id = ? AND deleted_at IS NULL').get(taskId);
    const accessErr = assertTaskAccess(req, taskRow);
    if (accessErr) return res.status(403).json({ error: accessErr });
  }
  const resolved = resolveVisionLlmProvider(req.user.id, modelId, modelVersion);
  if (!resolved?.activeKey) {
    return res.json({ executionMode: 'local_fallback', decision: null });
  }
  const guardErr = enforceModelEnabledAndQuota(req, resolved);
  if (guardErr) return res.status(guardErr.status).json({ error: guardErr.error });

  let activeImageBuffer = null;
  let activeImageMime = 'image/jpeg';
  if (activeImageUrl) {
    try {
      activeImageBuffer = readLocalAssetBuffer(activeImageUrl);
      if (/\.png($|\?)/i.test(activeImageUrl)) activeImageMime = 'image/png';
      else if (/\.webp($|\?)/i.test(activeImageUrl)) activeImageMime = 'image/webp';
    } catch {
      activeImageBuffer = null;
    }
  }

  const paletteStr = Array.isArray(colorPalette)
    ? colorPalette.map((c) => `${c.name}(${c.hex})`).join('、')
    : '';
  const systemPrompt =
    `你是「博韵云创」博物馆文创 AI 设计总控智能体。你不仅能听懂设计师的自然中文表达，还能**亲眼看到当前画布上的图稿**并调用后台专业图像引擎执行真实操作。\n` +
    `【当前项目上下文】\n` +
    `- 项目名称：${taskTitle}\n` +
    `- 馆藏与文物：${museum} · ${dynasty}「${artifactName}」\n` +
    `- 品类与材质：${category} ｜ ${(materials || []).join('、')}\n` +
    `- 工艺约束：${constraints || '保留文物核心造型与纹样神韵'}\n` +
    `- 锁定色卡：${paletteStr || '原器主色'}\n` +
    `- 不可变元素：${(immutableElements || []).join('；') || '核心器型轮廓与主纹样比例'}\n` +
    `- 当前画布图稿：${activeTabTitle || '当前图稿'}${hasMasterImage ? '（项目已有锁定主基准图）' : ''}\n` +
    (selectedPartName ? `- 设计师当前已选中局部/部件：「${selectedPartName}」\n` : '') +
    (knowledgeRefTitle ? `- 已引入知识库参考：「${knowledgeRefTitle}」（${knowledgeRefPrompt.slice(0, 120)}）\n` : '') +
    (workflowStepIndex !== null ? `- 当前处于引导步骤第 ${Number(workflowStepIndex) + 1} 步\n` : '') +
    `\n【严格决策规则】请根据设计师最新一句话的真实意图，选择**最精准的一个 action**：\n` +
    `1. "chat"：设计师在提问、探讨思路、让你点评画布配色/比例/造型/工艺、询问建议，或者还没决定画图时——**必须选 chat，绝对不要瞎出图**！结合你亲眼看到的画布图稿直接给出专业、具体、说人话的回复。\n` +
    `2. "detect_parts"：设计师想让你识别/选中画面中的文物部件或各个独立器物以便局部修改（如“帮我识别一下部件”“把每个壶选出来”“选中底座”“识别可改区域”）时选此项。\n` +
    `3. "lineart"：设计师明确要提取/重绘黑白轮廓线稿、白描稿、矢量描线图时选此项。\n` +
    `4. "concept"：设计师明确要生成单个文创产品正式效果图/主方案时选此项。\n` +
    `4.5. "ab_compare"：设计师希望同时出 A/B/C 三个差异化方向对比选稿（如“出 A/B/C 方案”“多方案同屏比选”“给我出三个不同风格对比一下”）时选此项。\n` +
    `5. "multiview"：设计师明确要生成正视图/侧视图/背视图/俯视图/三视图时选此项（将强制锚定主基准图像素）。\n` +
    `6. "exploded"：设计师明确要生成拆分组合图、结构拆解图、爆炸分解图（展示各部件装配结构）时选此项（强制锚定主基准图像素）。\n` +
    `7. "packaging"：设计师明确要生成配套礼盒包装图、天地盖/内托效果图时选此项（强制锚定主基准图像素，盒内器物必须与主方案完全一致）。\n` +
    `8. "batch_suite"：设计师明确要求“一键出套图”“把三视图、拆分图和包装一起出了”时选此项。\n` +
    `9. "inpaint"：设计师要对当前画布图做**局部或整体改稿**（改颜色、换釉色、改器型比例、加金边、简化纹样、去杂物、修改已选中的某个部件等）时选此项——基于当前画布图执行像素级重绘。\n` +
    `10. "review" / "proofing"：汇总送审资料包 / 生成打样工艺单（Tech Pack）。\n` +
    `\n【出图提示词铁律】只要 action 需要生图/改图，你的 imagePrompt 必须：\n` +
    `- 具体描述画面视觉细节、材质质感、构图布光，且**明确强调与参考图保持造型、纹样、比例、色卡高度一致**；\n` +
    `- 严禁包含“走全流程”“确认”“步骤”等流程词，严禁生成任何 UI 界面、流程图、海报文字或按钮！\n` +
    `\n请**仅输出一个合法 JSON 对象**（不要 Markdown 代码块或任何多余说明）：\n` +
    `{"thought":["1. 观察与意图理解...","2. 一致性与执行决策..."],"reply":"直接给设计师看的专业自然回复(60-180字，若将出图请简洁说明你要怎么画/怎么保持一致)","action":"chat|detect_parts|lineart|concept|ab_compare|multiview|exploded|packaging|batch_suite|inpaint|review|proofing","imagePrompt":"仅出图/改图时填写高质量中文视觉提示词","keepPrompt":"必须保持不变的核心器型/纹样/配色","referenceRole":"artifact|master|active|knowledge_ref","segmentHint":"仅detect_parts时填写识别重点"}`;

  try {
    const out = await executeLiveAgentOrchestrate({
      resolved,
      systemPrompt,
      messages,
      activeImageBuffer,
      activeImageMime,
    });
    const latencyMs = Date.now() - started;
    recordAiCallLog({
      userId: req.user.id,
      userName: req.user.name,
      taskId: taskId || '',
      taskTitle,
      action: `智能体决策(${out?.decision?.action || 'chat'})`,
      modelId: resolved.model.id,
      keySource: resolved.keySource || 'company',
      executionMode: 'live',
      status: 'success',
      latencyMs,
      promptSummary: messages[messages.length - 1]?.content || '',
      errorMessage: '',
    });
    res.json({
      executionMode: 'live',
      modelUsed: out.modelUsed,
      decision: out.decision,
      latencyMs,
    });
  } catch (err) {
    const latencyMs = Date.now() - started;
    res.json({
      executionMode: 'live_error',
      errorMessage: friendlyAiError(err, '智能体推理超时或失败'),
      decision: null,
      latencyMs,
    });
  }
});

// 0.6 AI Vision Click-to-Select Object & Part Detection!
app.post('/api/ai/detect-parts', requireAuth, async (req, res) => {
  const { taskId, imageUrl = '', instruction = '', clickPoint = null, regionBox, modelId = 'chatgpt', modelVersion } = req.body || {};
  const started = Date.now();
  if (!imageUrl) return res.status(400).json({ error: '缺少待识别图片地址' });
  if (regionBox !== undefined && (!regionBox ||
    ![regionBox.x, regionBox.y, regionBox.w, regionBox.h].every(Number.isFinite) ||
    regionBox.x < 0 || regionBox.y < 0 || regionBox.w <= 0 || regionBox.h <= 0 ||
    regionBox.x + regionBox.w > 100.000001 || regionBox.y + regionBox.h > 100.000001)) {
    return res.status(400).json({ error: '框选区域必须是图片内的有效百分比坐标' });
  }
  if (taskId) {
    const taskRow = db.prepare('SELECT * FROM tasks WHERE id = ? AND deleted_at IS NULL').get(taskId);
    const accessErr = assertTaskAccess(req, taskRow);
    if (accessErr) return res.status(403).json({ error: accessErr });
  }

  const resolved = resolveVisionLlmProvider(req.user.id, modelId, modelVersion);
  if (!resolved?.activeKey) {
    return res.status(400).json({ error: '请先在模型中心配置支持视觉识别的大模型 Key（如 GPT-6.3 Astra）' });
  }
  const guardErr = enforceModelEnabledAndQuota(req, resolved);
  if (guardErr) return res.status(guardErr.status).json({ error: guardErr.error });

  const imgBuf = readLocalAssetBuffer(imageUrl);
  if (!imgBuf) return res.status(404).json({ error: '无法读取画布图片文件' });
  const mime = /\.png($|\?)/i.test(imageUrl)
    ? 'image/png'
    : /\.webp($|\?)/i.test(imageUrl)
      ? 'image/webp'
      : 'image/jpeg';

  try {
    const detected = await executeLiveVisionDetectLayers({
      resolved,
      imageBuffer: imgBuf,
      mimeType: mime,
      instruction,
      clickPoint,
      regionBox,
    });
    // The model supplies only the name for a manual selection, never its geometry.
    const regionName = detected?.objects?.[0]?.name;
    const parts = regionBox
      ? (typeof regionName === 'string' && regionName.trim()
        ? [{ id: `part-${Date.now()}-0`, name: regionName.trim(), kind: 'detail', box: regionBox }]
        : [])
      : (detected?.objects || [])
      .filter((o) => Array.isArray(o?.box) && o.box.length === 4)
      .slice(0, 12)
      .map((o, idx) => {
        const x1 = Math.max(0, Math.min(98, Number(o.box[0]) / 10));
        const y1 = Math.max(0, Math.min(98, Number(o.box[1]) / 10));
        const x2 = Math.max(x1 + 3, Math.min(100, Number(o.box[2]) / 10));
        const y2 = Math.max(y1 + 3, Math.min(100, Number(o.box[3]) / 10));
        return {
          id: `part-${Date.now()}-${idx}`,
          name: String(o.name || `部件 ${idx + 1}`).trim(),
          kind: o.kind === 'detail' ? 'detail' : 'object',
          box: {
            x: Number(x1.toFixed(2)),
            y: Number(y1.toFixed(2)),
            w: Number((x2 - x1).toFixed(2)),
            h: Number((y2 - y1).toFixed(2)),
          },
        };
      });

    let clickedPart = null;
    if (clickPoint && parts.length > 0) {
      const cx = Number(clickPoint.x) / 10;
      const cy = Number(clickPoint.y) / 10;
      // Prefer smallest box containing the click point; else fallback to LLM's clickedIndex or nearest center
      const containing = parts
        .filter((p) => cx >= p.box.x - 2 && cx <= p.box.x + p.box.w + 2 && cy >= p.box.y - 2 && cy <= p.box.y + p.box.h + 2)
        .sort((a, b) => a.box.w * a.box.h - b.box.w * b.box.h);
      if (containing.length > 0) {
        clickedPart = containing[0];
      } else if (detected?.clickedIndex >= 0 && parts[detected.clickedIndex]) {
        clickedPart = parts[detected.clickedIndex];
      } else {
        clickedPart = [...parts].sort((a, b) => {
          const da = Math.hypot(a.box.x + a.box.w / 2 - cx, a.box.y + a.box.h / 2 - cy);
          const db = Math.hypot(b.box.x + b.box.w / 2 - cx, b.box.y + b.box.h / 2 - cy);
          return da - db;
        })[0];
      }
    }

    const latencyMs = Date.now() - started;
    recordAiCallLog({
      userId: req.user.id,
      userName: req.user.name,
      taskId: taskId || '',
      taskTitle: 'AI 点选识别文物器物',
      action: clickedPart ? `AI 点选(${clickedPart.name})` : `AI 识别部件(${parts.length}处)`,
      modelId: resolved.model.id,
      keySource: resolved.keySource || 'company',
      executionMode: 'live',
      status: 'success',
      latencyMs,
      promptSummary: clickPoint ? `点击(${clickPoint.x},${clickPoint.y}) -> ${clickedPart?.name || ''}` : instruction || '识别画面独立器物',
      errorMessage: '',
    });
    res.json({ ok: true, parts, clickedPart, modelUsed: detected?.modelUsed, latencyMs });
  } catch (err) {
    res.status(502).json({ error: friendlyAiError(err, 'AI 物体识别失败，请稍后重试') });
  }
});

// 0.7 Multimodal Artifact DNA Deconstruction + 4 Actionable Cultural-Creative Proposals
app.post('/api/ai/artifact-dna', requireAuth, async (req, res) => {
  const { taskId = '', imageUrl = '', artifactName = '', museum = '', modelId = 'chatgpt', modelVersion } = req.body || {};
  const started = Date.now();
  if (!imageUrl) return res.status(400).json({ error: '缺少文物图片地址' });
  if (taskId) {
    const taskRow = db.prepare('SELECT * FROM tasks WHERE id = ? AND deleted_at IS NULL').get(taskId);
    const accessErr = assertTaskAccess(req, taskRow);
    if (accessErr) return res.status(403).json({ error: accessErr });
  }

  const resolved = resolveVisionLlmProvider(req.user.id, modelId, modelVersion);
  if (!resolved?.activeKey) {
    return res.status(400).json({ error: '请先在「模型中心」配置支持视觉的大模型 Key' });
  }
  const guardErr = enforceModelEnabledAndQuota(req, resolved);
  if (guardErr) return res.status(guardErr.status).json({ error: guardErr.error });

  const imgBuf = readLocalAssetBuffer(imageUrl);
  if (!imgBuf) return res.status(404).json({ error: '无法读取文物原图文件' });
  const mime = /\.png($|\?)/i.test(imageUrl) ? 'image/png' : /\.webp($|\?)/i.test(imageUrl) ? 'image/webp' : 'image/jpeg';

  try {
    const result = await executeLiveArtifactDna({
      resolved,
      imageBuffer: imgBuf,
      mimeType: mime,
      artifactName,
      museum,
    });
    const latencyMs = Date.now() - started;
    recordAiCallLog({
      userId: req.user.id,
      userName: req.user.name,
      taskId,
      taskTitle: artifactName || '文物基因解构',
      action: '文物基因解构与爆款企划',
      modelId: resolved.model.id,
      keySource: resolved.keySource || 'company',
      executionMode: 'live',
      status: 'success',
      latencyMs,
      promptSummary: `解构文物基因：${artifactName || imageUrl}`,
      errorMessage: '',
    });
    res.json({ ok: true, dna: result.dna, modelUsed: result.modelUsed, latencyMs });
  } catch (err) {
    res.status(502).json({ error: friendlyAiError(err, '文物基因解析失败，请稍后重试') });
  }
});

// 0.8 Cultural Storytelling Pitch & Factory Proofing Spec Generator
app.post('/api/ai/cultural-narrative', requireAuth, async (req, res) => {
  const {
    taskId = '',
    mode = 'pitch',
    imageUrl = '',
    taskTitle = '',
    museum = '',
    artifactName = '',
    dynasty = '',
    materials = '',
    selectedCardTitles = [],
    customDimensions = '',
    modelId = 'chatgpt',
    modelVersion,
  } = req.body || {};
  const started = Date.now();
  if (taskId) {
    const taskRow = db.prepare('SELECT * FROM tasks WHERE id = ? AND deleted_at IS NULL').get(taskId);
    const accessErr = assertTaskAccess(req, taskRow);
    if (accessErr) return res.status(403).json({ error: accessErr });
  }
  const resolved = resolveVisionLlmProvider(req.user.id, modelId, modelVersion);
  if (!resolved?.activeKey) {
    return res.status(400).json({ error: '请先在「模型中心」配置可用大模型 Key' });
  }
  const guardErr = enforceModelEnabledAndQuota(req, resolved);
  if (guardErr) return res.status(guardErr.status).json({ error: guardErr.error });

  const imgBuf = imageUrl ? readLocalAssetBuffer(imageUrl) : null;
  const mime = /\.png($|\?)/i.test(imageUrl) ? 'image/png' : /\.webp($|\?)/i.test(imageUrl) ? 'image/webp' : 'image/jpeg';

  try {
    const result = await executeLiveCulturalNarrative({
      resolved,
      imageBuffer: imgBuf,
      mimeType: mime,
      mode,
      taskTitle,
      museum,
      artifactName,
      dynasty,
      materials,
      selectedCardTitles,
      customDimensions,
    });
    const latencyMs = Date.now() - started;
    recordAiCallLog({
      userId: req.user.id,
      userName: req.user.name,
      taskId,
      taskTitle: taskTitle || artifactName || '文化叙事与工艺单',
      action: mode === 'proofing' ? 'AI 生成工厂打样工艺单' : 'AI 策划文化命名与提案文案',
      modelId: resolved.model.id,
      keySource: resolved.keySource || 'company',
      executionMode: 'live',
      status: 'success',
      latencyMs,
      promptSummary: `${mode === 'proofing' ? '打样工艺单' : '文化叙事提案'}：${taskTitle}`,
      errorMessage: '',
    });
    res.json({ ok: true, payload: result.payload, modelUsed: result.modelUsed, latencyMs });
  } catch (err) {
    res.status(502).json({ error: friendlyAiError(err, '生成失败，请稍后重试') });
  }
});

// 1. Cultural Creative Chat & Prompt Assistant (ChatGPT / Doubao)
app.post('/api/ai/chat', requireAuth, async (req, res) => {
  const {
    taskId,
    taskTitle,
    museum,
    artifactName,
    dynasty,
    category,
    messages = [],
    modelId = 'chatgpt',
    modelVersion,
    systemInstruction,
  } = req.body || {};
  const safeMessages = Array.isArray(messages)
    ? messages.filter((m) => m && typeof m === 'object' && typeof m.content === 'string')
    : [];
  const started = Date.now();
  const baseResolved = resolveExecutionKey(req.user.id, modelId);
  const guardErr = enforceModelEnabledAndQuota(req, baseResolved);
  if (guardErr) return res.status(guardErr.status).json({ error: guardErr.error });
  const resolved = baseResolved && modelVersion ? { ...baseResolved, modelVersion } : baseResolved;
  const systemPrompt =
    systemInstruction ||
    `你是博韵文化博物馆文创设计总监 AI 助手。当前项目：${taskTitle || '文创产品'}（博物馆：${museum || '博物馆'}，年代：${dynasty || ''}，文物原型：${artifactName || ''}，品类：${category || ''}）。请结合中国传统工艺（冷珐琅、古法鎏金、花丝镶嵌、青瓷釉色、特种纸烫金）直接、简洁、专业地回应设计师的具体诉求，不要说空洞套话。`;

  let reply = '';
  let reasoning = '';
  let executionMode = 'local_engine';
  let keySource = resolved?.keySource || 'local_fallback';
  let errorMsg = '';

  try {
    const liveResult = await executeLiveChat({ resolved, systemPrompt, messages: safeMessages });
    if (liveResult?.reply) {
      reply = liveResult.reply;
      reasoning = liveResult.reasoning || '';
      executionMode = 'live';
    }
  } catch (err) {
    errorMsg = friendlyAiError(err, '云端模型调用失败');
  }

  // If the user HAS configured a real API key and the call failed, NEVER fabricate fake canned dialogue — surface the honest API error!
  if (!reply && resolved?.activeKey) {
    reply = `云端模型（${resolved.modelVersion || modelId}）调用失败：${errorMsg || '未返回有效内容'}。请检查模型名称、接口地址或余额配额后重试。`;
    executionMode = 'live_error';
  }

  if (!reply) {
    const lastQ = safeMessages[safeMessages.length - 1]?.content || '';
    reply =
      `结合「${artifactName || taskTitle}」的${dynasty || '传统'}工艺特征，针对「${lastQ.slice(0, 40)}」建议方向：\n\n` +
      `1. **核心纹样转译**：保留器物最具辨识度的浮雕层次与收口曲线，将局部轮廓简化为 1.2mm 金属压铸边界，方便 Illustrator 矢量出图与开模。\n` +
      `2. **现代材质对比**：采用半透冷珐琅（低饱和矿物釉色）搭配 18K 哑光拉丝仿古金边，规避廉价高亮反光。\n` +
      `3. **礼盒延展建议**：配套细纹特种纸天地盖，封面仅用极细烫金线稿压住视觉重心。\n\n` +
      `> 当前引擎尚未配置 API Key，以上为基础工艺参考；在「模型中心」接入真实 Key 后将实时返回云端模型原生对话。`;
  }

  const latencyMs = Date.now() - started;
  recordAiCallLog({
    userId: req.user.id,
    userName: req.user.name,
    taskId,
    taskTitle,
    action: '云端实时对话与工艺分析',
    modelId,
    keySource,
    executionMode,
    status: executionMode === 'live_error' ? 'error' : 'success',
    latencyMs,
    promptSummary: safeMessages[safeMessages.length - 1]?.content || '',
    errorMessage: errorMsg,
  });

  res.json({ reply, reasoning, executionMode, keySource, latencyMs, errorMessage: errorMsg || undefined });
});

// 2. Stage 02 Real Concept / Multiview / Exploded / Packaging Image Generation (with Pixel-Conditioned Reference Locking!)
app.post('/api/ai/generate', requireAuth, async (req, res) => {
  const {
    taskId,
    modelId = 'liblib',
    modelVersion,
    prompt = '',
    negativePrompt = '',
    aspectRatio = '1:1',
    styleTag = 'AI 生成方案',
    fallbackImage = '',
    referenceImageUrl = '',
    styleRefImageUrl = '',
    extraRefImageUrls = [],
    seed: reqSeed = null,
    refWeight: reqRefWeight = null,
    immutableElements: reqImmutable = [],
  } = req.body || {};
  const normalizedRefWeight =
    reqRefWeight !== null && reqRefWeight !== undefined && Number.isFinite(Number(reqRefWeight))
      ? Math.max(0.1, Math.min(1, Number(reqRefWeight)))
      : null;
  const normalizedImmutable = Array.isArray(reqImmutable)
    ? reqImmutable.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 12)
    : [];

  const started = Date.now();
  const taskRow = taskId ? db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId) : null;
  const taskAccessErr = assertTaskAccess(req, taskRow);
  if (taskAccessErr) return res.status(403).json({ error: taskAccessErr });

  const resolved = resolveImageProvider(req.user.id, modelId, modelVersion);
  const guardErr = enforceModelEnabledAndQuota(req, resolved);
  if (guardErr) return res.status(guardErr.status).json({ error: guardErr.error });
  const taskObj = taskRow ? JSON.parse(taskRow.payload_json) : null;

  let resultUrl = '';
  let executionMode = 'local_engine';
  let referenceConditioned = false;
  let actualModelUsed = resolved?.modelVersion || '';
  let usedSeed = reqSeed !== null && reqSeed !== undefined && String(reqSeed).trim() !== '' ? Number(reqSeed) : null;
  let seedSupported = false;
  let errorMsg = '';

  const refBuf = referenceImageUrl ? readLocalAssetBuffer(referenceImageUrl) : null;
  const styleBuf = styleRefImageUrl ? readLocalAssetBuffer(styleRefImageUrl) : null;
  const extraRefBuffers = Array.isArray(extraRefImageUrls)
    ? extraRefImageUrls
        .slice(0, 4)
        .map((u) => (typeof u === 'string' && u.trim() ? readLocalAssetBuffer(u.trim()) : null))
        .filter(Boolean)
    : [];
  const strictReference =
    Boolean(refBuf) &&
    (req.body?.strictReference === true ||
      /三视图|线稿|拆分|爆炸|展陈|实拍|礼盒|材质|试穿|融合|混搭|合图|多品|精修|纹样/.test(String(styleTag || '')));

  if (resolved?.activeKey) {
    try {
      const publicSourceImageUrl = refBuf ? registerEphemeralRefBuffer(req, refBuf) : '';
      const live = await executeLiveImageGeneration({
        resolved,
        prompt,
        negativePrompt,
        aspectRatio,
        referenceBuffer: refBuf,
        styleRefBuffer: styleBuf,
        extraRefBuffers,
        publicSourceImageUrl,
        strictReference,
        seed: usedSeed,
      });
      if (live?.imageUrl) {
        resultUrl = live.imageUrl;
        executionMode = 'live';
        referenceConditioned = Boolean(live.referenceConditioned);
        if (live.modelUsed) actualModelUsed = live.modelUsed;
        if (live.seed !== undefined) usedSeed = live.seed;
        if (live.seedSupported !== undefined) seedSupported = Boolean(live.seedSupported);
      }
    } catch (err) {
      errorMsg = friendlyAiError(err, '云端生图接口调用失败');
      executionMode = 'live_error';
    }
  }

  // If user configured a real API key and the call failed, report honestly instead of pretending the unchanged original photo is a new design!
  if (executionMode === 'live_error') {
    const latencyMs = Date.now() - started;
    recordAiCallLog({
      userId: req.user.id,
      userName: req.user.name,
      taskId: taskObj?.id || '',
      taskTitle: taskObj?.title || '',
      action: styleTag || '概念生图',
      modelId: resolved?.model?.id || modelId,
      keySource: resolved?.keySource || 'company',
      executionMode: 'live_error',
      status: 'error',
      latencyMs,
      promptSummary: prompt,
      resultUrl: '',
      errorMessage: errorMsg,
    });
    return res.json({
      variant: null,
      task: taskObj,
      executionMode: 'live_error',
      referenceConditioned: false,
      keySource: resolved?.keySource || 'company',
      latencyMs,
      errorMessage: errorMsg,
      notice: `云端生图失败：${errorMsg}`,
    });
  }

  if (!resultUrl) {
    executionMode = 'local_preview';
    resultUrl = fallbackImage || taskObj?.concepts?.[0]?.image || taskObj?.artifactImage || '/assets/concept_celadon_a.jpg';
  }

  const seed =
    usedSeed !== null && Number.isFinite(usedSeed)
      ? Math.max(0, Math.floor(usedSeed))
      : Math.floor(10000000 + Math.random() * 89999999);
  const variant = {
    id: `c-${Date.now()}`,
    title: `${styleTag} #${(taskObj?.concepts?.length || 0) + 1}`,
    styleTag,
    image: resultUrl,
    modelId: resolved?.model?.id || modelId,
    prompt,
    seed,
    aspectRatio,
    createdAt: shortDateTime(),
    isMaster: false,
    notes:
      executionMode === 'live'
        ? `${referenceConditioned ? '已锁定参考图像素一致生成 · ' : ''}由 ${resolved?.model?.name}（${actualModelUsed || resolved?.modelVersion || '生图引擎'}）实时生成`
        : '当前引擎尚未配置 API Key，已展示本地预演方案；在模型中心填入 Key 后即可真实调用云端生图',
  };

  if (taskObj) {
    taskObj.concepts = [variant, ...(taskObj.concepts || [])];
    db.prepare(
      `UPDATE tasks SET payload_json = ?, updated_at = datetime('now', 'localtime') WHERE id = ?`
    ).run(JSON.stringify(taskObj), taskObj.id);
  }

  const latencyMs = Date.now() - started;
  const consistencyLogTag = [
    normalizedRefWeight !== null ? `refWeight=${normalizedRefWeight}` : '',
    usedSeed !== null ? `seed=${usedSeed}` : '',
    normalizedImmutable.length > 0 ? `immutable=[${normalizedImmutable.join('、')}]` : '',
  ]
    .filter(Boolean)
    .join(' ');
  recordAiCallLog({
    userId: req.user.id,
    userName: req.user.name,
    taskId: taskObj?.id || '',
    taskTitle: taskObj?.title || '',
    action: `${styleTag || '概念生图'}${referenceConditioned ? '(图生图锁一致)' : ''}`,
    modelId: resolved?.model?.id || modelId,
    keySource: resolved?.keySource || 'local_fallback',
    executionMode,
    status: 'success',
    latencyMs,
    promptSummary: consistencyLogTag ? `[${consistencyLogTag}] ${prompt}` : prompt,
    resultUrl,
    errorMessage: errorMsg,
  });

  res.json({
    variant,
    task: taskObj,
    executionMode,
    referenceConditioned,
    modelUsed: actualModelUsed || undefined,
    seed,
    seedSupported,
    refWeight: normalizedRefWeight,
    immutableElements: normalizedImmutable,
    keySource: resolved?.keySource || 'local_fallback',
    latencyMs,
    notice:
      executionMode === 'live'
        ? referenceConditioned
          ? '已锚定参考图像素完成高一致性生图'
          : '云端模型已实时生成'
        : '未配置该引擎 API Key，已生成本地预演结果',
  });
});

// 3. Stage 03 REAL Masked Inpainting (persists actual masked output PNG to /uploads/ + SQLite version snapshot!)
app.post('/api/ai/inpaint', requireAuth, async (req, res) => {
  const {
    taskId,
    modelId = 'liblib',
    modelVersion,
    sourceImageUrl = '',
    maskDataUrl = '',
    localCompositeDataUrl = '',
    prompt = '',
    keepPrompt = '',
    glazeName = '定制局部重绘',
  } = req.body || {};

  const started = Date.now();
  const taskRow = taskId ? db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId) : null;
  const taskAccessErr = assertTaskAccess(req, taskRow);
  if (taskAccessErr) return res.status(403).json({ error: taskAccessErr });

  const resolved = resolveImageProvider(req.user.id, modelId, modelVersion);
  const guardErr = enforceModelEnabledAndQuota(req, resolved);
  if (guardErr) return res.status(guardErr.status).json({ error: guardErr.error });
  const taskObj = taskRow ? JSON.parse(taskRow.payload_json) : null;

  let resultUrl = '';
  let executionMode = 'local_masked';
  let actualModelUsed = resolved?.modelVersion || '';
  let errorMsg = '';

  // 1) Try live cloud provider when API key is configured
  if (resolved?.activeKey) {
    try {
      const sourceBuf = readLocalAssetBuffer(sourceImageUrl);
      const maskBuf = maskDataUrl ? readLocalAssetBuffer(maskDataUrl) : null;
      if (!sourceBuf) {
        throw new Error('无法读取待精修原图文件');
      }
      const publicSourceImageUrl = registerEphemeralRefBuffer(req, sourceBuf);
      const live = await executeLiveInpaint({
        resolved,
        sourceBuffer: sourceBuf,
        maskBuffer: maskBuf,
        publicSourceImageUrl,
        prompt,
        keepPrompt,
      });
      if (live?.imageUrl) {
        resultUrl = live.imageUrl;
        executionMode = 'live';
        if (live.modelUsed) actualModelUsed = live.modelUsed;
      } else {
        throw new Error('云端精修接口未返回结果图');
      }
    } catch (err) {
      errorMsg = friendlyAiError(err, '云端重绘调用失败');
      executionMode = 'live_error';
    }
  }

  // If user configured a real API key and cloud edit failed, report honestly instead of returning the unchanged source image!
  if (executionMode === 'live_error') {
    const latencyMs = Date.now() - started;
    recordAiCallLog({
      userId: req.user.id,
      userName: req.user.name,
      taskId: taskObj?.id || '',
      taskTitle: taskObj?.title || '',
      action: `局部重绘 · ${glazeName}`,
      modelId,
      keySource: resolved?.keySource || 'company',
      executionMode: 'live_error',
      status: 'error',
      latencyMs,
      promptSummary: `${prompt} | 保留: ${keepPrompt}`,
      resultUrl: '',
      errorMessage: errorMsg,
    });
    return res.json({
      resultUrl: '',
      task: taskObj,
      executionMode: 'live_error',
      keySource: resolved?.keySource || 'company',
      latencyMs,
      errorMessage: errorMsg,
      notice: `云端局部精修失败：${errorMsg}`,
    });
  }

  // 2) Persist real pixel-masked composite image to /uploads/ only when running without cloud API key
  if (!resultUrl && localCompositeDataUrl) {
    const saved = saveDataUrlToUploads(localCompositeDataUrl, 'inpaint');
    if (saved) resultUrl = saved;
  }
  if (!resultUrl) {
    resultUrl = taskObj?.inpaintAfterImage || sourceImageUrl;
  }

  // 3) Save real version snapshot & update task in SQLite
  if (taskObj) {
    taskObj.inpaintAfterImage = resultUrl;
    const nextVerNum = `v2.${(taskObj.versions?.length || 0) + 1}`;
    const snap = {
      id: `v-${Date.now()}`,
      version: nextVerNum,
      stage: 'deepen',
      title: `局部重绘 · ${glazeName}`,
      image: resultUrl,
      modelId,
      author: req.user.name,
      timestamp: shortDateTime(),
      note: `修改要求：${prompt || glazeName}${keepPrompt ? ` ｜ 保持不变：${keepPrompt}` : ''}`,
    };
    taskObj.versions = [snap, ...(taskObj.versions || [])];
    db.prepare(
      `UPDATE tasks SET payload_json = ?, updated_at = datetime('now', 'localtime') WHERE id = ?`
    ).run(JSON.stringify(taskObj), taskObj.id);
  }

  const latencyMs = Date.now() - started;
  recordAiCallLog({
    userId: req.user.id,
    userName: req.user.name,
    taskId: taskObj?.id || '',
    taskTitle: taskObj?.title || '',
    action: `局部重绘 · ${glazeName}`,
    modelId,
    keySource: resolved?.keySource || 'local_fallback',
    executionMode,
    status: 'success',
    latencyMs,
    promptSummary: `${prompt} | 保留: ${keepPrompt}`,
    resultUrl,
    errorMessage: errorMsg,
  });

  res.json({
    resultUrl,
    task: taskObj,
    executionMode,
    modelUsed: actualModelUsed || undefined,
    keySource: resolved?.keySource || 'local_fallback',
    latencyMs,
    notice:
      executionMode === 'live'
        ? `云端 ${actualModelUsed || resolved?.model?.shortName} 局部精修已完成并生成新版本`
        : '已按涂抹蒙版与文字要求完成本地局部重绘并写入版本库',
  });
});

// 4. Stage 01 REAL AI Semantic Lineart Extraction (calls live multimodal/img2img model first, local contour fallback only when no Key is configured)
app.post('/api/ai/lineart', requireAuth, async (req, res) => {
  const {
    taskId,
    modelId = 'liblib',
    modelVersion,
    sourceImageUrl = '',
    style = 'vector',
    denoise = 68,
    prompt = '',
    localLineartDataUrl = '',
  } = req.body || {};
  const started = Date.now();
  const taskRow = taskId ? db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId) : null;
  const taskAccessErr = assertTaskAccess(req, taskRow);
  if (taskAccessErr) return res.status(403).json({ error: taskAccessErr });

  const taskObj = taskRow ? JSON.parse(taskRow.payload_json) : null;

  const resolved = resolveImageProvider(req.user.id, modelId, modelVersion);
  const guardErr = enforceModelEnabledAndQuota(req, resolved);
  if (guardErr) return res.status(guardErr.status).json({ error: guardErr.error });
  const execResolved = resolved;

  let resultUrl = '';
  let executionMode = 'local_contour';
  let errorMsg = '';
  let actualLineartModel = '';

  const stylePromptMap = {
    vector:
      'clean black-and-white vector technical line art, bold closed outer contour, clear uniform interior decorative lines',
    minimal:
      'minimalist black-and-white vector die-cut outline, bold closed outer silhouette and primary motif lines only, simplify tiny surface grain',
    fine:
      'fine detailed gongbi black-and-white ink line art, faithfully tracing the exact outer silhouette and every carved/relief motif of the reference image',
  };
  const semanticLineartPrompt = [
    'Strict 2D black-and-white technical line art illustration (纯黑白单色白描矢量线稿) tracing the EXACT subject, silhouette, proportions, and motifs of the reference image.',
    stylePromptMap[style] || stylePromptMap.vector,
    'Pure solid #FFFFFF white background, crisp dark #000000 ink strokes, 100% closed outer contour, zero background clutter, zero shadows, zero metallic glare, zero gradients, do NOT add or invent any unrelated objects.',
    prompt ? `Additional requirement: ${prompt}` : '',
  ]
    .filter(Boolean)
    .join(' ');

  // 1) Prioritize LIVE Cloud AI Image-to-Image Semantic Lineart whenever any API Key is configured!
  if (execResolved?.activeKey) {
    try {
      const srcPath = sourceImageUrl || taskObj?.artifactImage || '';
      const sourceBuf = srcPath ? readLocalAssetBuffer(srcPath) : null;
      if (sourceBuf) {
        const publicSourceImageUrl = registerEphemeralRefBuffer(req, sourceBuf);
        const live = await executeLiveInpaint({
          resolved: execResolved,
          sourceBuffer: sourceBuf,
          maskBuffer: null,
          publicSourceImageUrl,
          prompt: semanticLineartPrompt,
          keepPrompt: '严格保持原器物轮廓比例与核心纹样布局不变，输出纯白底黑白闭合线稿',
          isLineart: true,
        });
        if (live?.imageUrl) {
          resultUrl = live.imageUrl;
          executionMode = 'live';
          actualLineartModel = live.modelUsed || execResolved?.modelVersion || execResolved?.model?.shortName || modelId;
        }
      }
    } catch (err) {
      errorMsg = friendlyAiError(err, '云端 AI 线稿模型调用失败');
    }
  }

  // 2) Fallback to local chroma-vector contour ONLY when provided; NEVER silently substitute an unrelated sample image!
  if (!resultUrl && localLineartDataUrl) {
    const saved = saveDataUrlToUploads(localLineartDataUrl, 'lineart');
    if (saved) resultUrl = saved;
  }
  if (!resultUrl) {
    const latencyMs = Date.now() - started;
    const finalMode = errorMsg ? 'live_error' : 'local_error';
    const finalErr =
      errorMsg || '当前未配置云端图像模型 Key，无法生成 AI 线稿；请前往「模型中心」填入 Key 后重试';
    recordAiCallLog({
      userId: req.user.id,
      userName: req.user.name,
      taskId: taskObj?.id || '',
      taskTitle: taskObj?.title || '',
      action: `语义白描线稿 (${style})`,
      modelId: execResolved?.model?.id || modelId,
      keySource: execResolved?.keySource || 'local_fallback',
      executionMode: finalMode,
      status: 'error',
      latencyMs,
      promptSummary: `风格=${style} 简化=${denoise}%`,
      resultUrl: '',
      errorMessage: finalErr,
    });
    return res.json({
      resultUrl: '',
      task: taskObj,
      executionMode: finalMode,
      latencyMs,
      errorMessage: finalErr,
      notice: finalErr,
    });
  }

  if (taskObj) {
    taskObj.lineartImage = resultUrl;
    taskObj._rev = Number(taskObj._rev || 0) + 1;
    taskObj._lastUpdatedBy = req.user.id;
    db.prepare(
      `UPDATE tasks SET payload_json = ?, updated_at = datetime('now', 'localtime') WHERE id = ?`
    ).run(JSON.stringify(taskObj), taskObj.id);
  }

  const latencyMs = Date.now() - started;
  recordAiCallLog({
    userId: req.user.id,
    userName: req.user.name,
    taskId: taskObj?.id || '',
    taskTitle: taskObj?.title || '',
    action: `语义白描线稿 (${style})`,
    modelId: execResolved?.model?.id || modelId,
    keySource: execResolved?.keySource || 'local_fallback',
    executionMode,
    status: 'success',
    latencyMs,
    promptSummary: `风格=${style} 简化=${denoise}%`,
    resultUrl,
    errorMessage: errorMsg,
  });

  res.json({
    resultUrl,
    task: taskObj,
    executionMode,
    modelUsed: actualLineartModel || undefined,
    latencyMs,
    notice:
      executionMode === 'live'
        ? `已由云端 ${execResolved?.model?.shortName || modelId} 完成语义级文创白描线稿重绘`
        : errorMsg
          ? `云端线稿模型暂未连通（${errorMsg}），已使用本地色度闭合轮廓算法预览；请检查模型中心 Key`
          : '当前未配置云端图像模型 Key，已用本地色度+闭合轮廓算法生成基础线稿；前往「模型中心」填入即梦 / Liblib / GPT Key 后可由 AI 按文物语义重绘出完整闭合的专业文创白描线稿',
  });
});

// Cloud Video AI Dispatch + Async Polling + Local Persistence (Kling / Volcengine Seedance / OpenAI-compat Relay)
const videoTaskRegistry = new Map();

function purgeExpiredVideoTasks() {
  const now = Date.now();
  for (const [id, entry] of videoTaskRegistry.entries()) {
    if (now - entry.createdAt > 3600 * 1000) videoTaskRegistry.delete(id);
  }
}

async function downloadRemoteVideoToUploads(remoteUrl, prefix = 'video') {
  await assertSafeOutboundUrlResolved(remoteUrl);
  const resp = await fetch(remoteUrl, { signal: AbortSignal.timeout(45000) });
  if (!resp.ok) throw new Error(`下载云端视频失败（HTTP ${resp.status}）`);
  const ct = String(resp.headers.get('content-type') || '').toLowerCase();
  const ext = ct.includes('webm') || /\.webm(\?|$)/i.test(remoteUrl) ? '.webm' : '.mp4';
  const buf = Buffer.from(await resp.arrayBuffer());
  if (buf.length < 1024) throw new Error('返回的云端视频文件过小或无效');
  if (buf.length > 80 * 1024 * 1024) throw new Error('云端视频文件超过 80MB 限制');
  const safePrefix = String(prefix || 'video').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20) || 'video';
  const filename = `${safePrefix}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`;
  fs.writeFileSync(path.join(UPLOADS_DIR, filename), buf);
  return `/uploads/${filename}`;
}

function resolveVideoProvider(userId, preferredModelId) {
  const normalized = preferredModelId === 'keling' ? 'kling' : String(preferredModelId || '').trim();
  const candidates = [];
  if (normalized) candidates.push(normalized);
  for (const id of ['kling', 'jimeng', 'doubao', 'wanxiang', 'chatgpt']) {
    if (!candidates.includes(id)) candidates.push(id);
  }
  const allRows = db.prepare('SELECT id, enabled FROM ai_models WHERE enabled = 1').all();
  for (const r of allRows) {
    if (!candidates.includes(r.id)) candidates.push(r.id);
  }
  for (const id of candidates) {
    const resolved = resolveExecutionKey(userId, id);
    if (resolved?.activeKey && resolved?.endpoint && resolved.model?.enabled !== false) {
      return resolved;
    }
  }
  return resolveExecutionKey(userId, normalized || 'kling');
}

app.post('/api/ai/video', requireAuth, async (req, res) => {
  purgeExpiredVideoTasks();
  const {
    taskId: projectTaskId = '',
    modelId = 'kling',
    modelVersion = '',
    prompt = '',
    imageUrl = '',
    durationSec = 5,
    ratio = '16:9',
  } = req.body || {};
  const started = Date.now();
  const resolved = resolveVideoProvider(req.user.id, modelId);
  if (!resolved?.activeKey || !resolved?.endpoint) {
    return res.status(503).json({
      error: `尚未在「模型中心」配置 ${resolved?.model?.shortName || '可灵/即梦/豆包'} 视频引擎的 API Key。您可先点「生成展陈运镜短片并回写画布」导出可播放的展示视频，或配置视频引擎 Key 后直接提交云端 AI 生成。`,
      needsKey: true,
    });
  }

  // Convert local /uploads or /assets image into a reachable ephemeral public URL (or base64 data URI)
  let resolvedImageInput = String(imageUrl || '').trim();
  if (resolvedImageInput && !/^https?:\/\//i.test(resolvedImageInput) && !resolvedImageInput.startsWith('data:')) {
    const localBuf = readLocalAssetBuffer(resolvedImageInput);
    if (localBuf) {
      const publicUrl = registerEphemeralRefBuffer(req, localBuf);
      resolvedImageInput = publicUrl || `data:image/jpeg;base64,${localBuf.toString('base64')}`;
    }
  }

  const rawEndpoint = String(resolved.endpoint || '').trim().replace(/\/+$/, '');
  const chosenModel = String(modelVersion || resolved.modelVersion || '').trim();
  let providerType = 'openai_compat';
  let submitUrl = rawEndpoint;
  let statusUrlTemplate = '';
  let requestBody = {};

  if (/volces\.com|ark\.cn-/i.test(rawEndpoint) || /seedance/i.test(chosenModel)) {
    providerType = 'volcengine_ark';
    const baseV3 = rawEndpoint.replace(/\/(images\/generations|chat\/completions|contents\/generations\/tasks).*$/i, '');
    submitUrl = `${baseV3}/contents/generations/tasks`;
    statusUrlTemplate = `${submitUrl}/{id}`;
    const content = [
      { type: 'text', text: `${prompt || '博物馆文创产品展示运镜'} --ratio ${ratio} --dur ${durationSec}` },
    ];
    if (resolvedImageInput) {
      content.push({ type: 'image_url', image_url: { url: resolvedImageInput } });
    }
    requestBody = {
      model: /seedance|video/i.test(chosenModel) ? chosenModel : 'doubao-seedance-1-0-lite-i2v-250428',
      content,
    };
  } else if (/klingai\.com/i.test(rawEndpoint)) {
    providerType = 'kling';
    submitUrl = /\/videos\/image2video/i.test(rawEndpoint)
      ? rawEndpoint
      : `${rawEndpoint}/v1/videos/image2video`;
    statusUrlTemplate = `${submitUrl}/{id}`;
    requestBody = {
      model_name: chosenModel || 'kling-v1-6',
      prompt: prompt || '博物馆文创产品展示运镜',
      image: resolvedImageInput || undefined,
      duration: String(durationSec >= 10 ? 10 : 5),
      aspect_ratio: ratio,
    };
  } else {
    providerType = 'openai_compat';
    if (/\/(videos|video)\/generations$/i.test(rawEndpoint) || /\/videos$/i.test(rawEndpoint)) {
      submitUrl = rawEndpoint;
    } else {
      const base = rawEndpoint.replace(/\/(chat\/completions|images\/generations|images\/edits)$/i, '');
      submitUrl = `${base}/video/generations`;
    }
    statusUrlTemplate = `${submitUrl}/{id}`;
    requestBody = {
      model: chosenModel || 'kling-v1-6',
      prompt: prompt || '博物馆文创产品展示运镜',
      image_url: resolvedImageInput || undefined,
      duration: durationSec,
      aspect_ratio: ratio,
    };
  }

  try {
    await assertSafeOutboundUrlResolved(submitUrl);
    const resp = await fetch(submitUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${resolved.activeKey}` },
      body: JSON.stringify(requestBody),
      signal: AbortSignal.timeout(30000),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const errMsg = data?.error?.message || data?.message || `云端视频接口返回 ${resp.status}`;
      recordAiCallLog({
        userId: req.user.id,
        userName: req.user.name,
        taskId: projectTaskId,
        taskTitle: '',
        action: 'AI 产品展示短视频',
        modelId: resolved.model?.id || modelId,
        keySource: resolved.keySource || 'company',
        executionMode: 'live',
        status: 'failed',
        latencyMs: Date.now() - started,
        promptSummary: String(prompt || '').slice(0, 120),
        errorMessage: errMsg,
      });
      return res.status(resp.status).json({ error: errMsg });
    }

    const remoteVideoUrl =
      data?.video_url ||
      data?.data?.video_url ||
      data?.content?.video_url ||
      data?.data?.task_result?.videos?.[0]?.url ||
      data?.data?.[0]?.url ||
      '';
    const upstreamTaskId = String(
      data?.id || data?.task_id || data?.data?.task_id || data?.data?.id || ''
    ).trim();

    if (remoteVideoUrl) {
      let localUrl = remoteVideoUrl;
      try {
        localUrl = await downloadRemoteVideoToUploads(remoteVideoUrl, 'video');
      } catch {
        // keep remote URL if download blocked
      }
      recordAiCallLog({
        userId: req.user.id,
        userName: req.user.name,
        taskId: projectTaskId,
        taskTitle: '',
        action: 'AI 产品展示短视频',
        modelId: resolved.model?.id || modelId,
        keySource: resolved.keySource || 'company',
        executionMode: 'live',
        status: 'success',
        latencyMs: Date.now() - started,
        promptSummary: String(prompt || '').slice(0, 120),
        resultUrl: localUrl,
      });
      return res.json({
        ok: true,
        status: 'succeeded',
        taskId: upstreamTaskId,
        videoUrl: localUrl,
        modelUsed: `${resolved.model?.shortName || modelId} (${requestBody.model || requestBody.model_name || chosenModel})`,
      });
    }

    if (!upstreamTaskId) {
      return res.status(502).json({ error: '云端视频接口未返回任务 ID 或视频地址，请检查模型配置是否支持视频生成' });
    }

    const statusUrl = statusUrlTemplate.replace('{id}', encodeURIComponent(upstreamTaskId));
    videoTaskRegistry.set(upstreamTaskId, {
      userId: req.user.id,
      projectTaskId,
      providerType,
      statusUrl,
      authHeader: `Bearer ${resolved.activeKey}`,
      modelId: resolved.model?.id || modelId,
      modelLabel: `${resolved.model?.shortName || modelId} (${requestBody.model || requestBody.model_name || chosenModel})`,
      keySource: resolved.keySource || 'company',
      prompt: String(prompt || '').slice(0, 120),
      createdAt: Date.now(),
      localUrl: '',
    });

    res.json({
      ok: true,
      status: 'processing',
      taskId: upstreamTaskId,
      videoUrl: '',
      modelUsed: `${resolved.model?.shortName || modelId} (${requestBody.model || requestBody.model_name || chosenModel})`,
    });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : '云端视频接口连接失败' });
  }
});

app.get('/api/ai/video/status/:taskId', requireAuth, async (req, res) => {
  purgeExpiredVideoTasks();
  const upstreamTaskId = String(req.params.taskId || '').trim();
  const entry = videoTaskRegistry.get(upstreamTaskId);
  if (!entry) {
    return res.status(404).json({ ok: false, status: 'failed', error: '未找到该视频渲染任务或任务已过期' });
  }
  if (entry.userId !== req.user.id && req.user.role !== 'lead') {
    return res.status(403).json({ ok: false, status: 'failed', error: '无权查询他人的视频生成任务' });
  }
  if (entry.localUrl) {
    return res.json({
      ok: true,
      status: 'succeeded',
      progress: 100,
      videoUrl: entry.localUrl,
      modelUsed: entry.modelLabel,
    });
  }

  try {
    await assertSafeOutboundUrlResolved(entry.statusUrl);
    const resp = await fetch(entry.statusUrl, {
      method: 'GET',
      headers: { Authorization: entry.authHeader },
      signal: AbortSignal.timeout(20000),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return res.status(resp.status).json({
        ok: false,
        status: 'failed',
        error: data?.error?.message || data?.message || `查询视频任务状态失败（HTTP ${resp.status}）`,
      });
    }

    const rawStatus = String(
      data?.status || data?.data?.task_status || data?.data?.status || ''
    ).toLowerCase();
    const remoteVideoUrl =
      data?.content?.video_url ||
      data?.video_url ||
      data?.data?.video_url ||
      data?.data?.task_result?.videos?.[0]?.url ||
      data?.data?.output?.video_url ||
      data?.output?.video_url ||
      '';

    if (
      remoteVideoUrl ||
      rawStatus === 'succeeded' ||
      rawStatus === 'succeed' ||
      rawStatus === 'completed' ||
      rawStatus === 'done'
    ) {
      if (!remoteVideoUrl) {
        return res.json({ ok: false, status: 'failed', error: '云端任务已完成但未返回视频下载地址' });
      }
      let localUrl = remoteVideoUrl;
      try {
        localUrl = await downloadRemoteVideoToUploads(remoteVideoUrl, 'video');
      } catch {
        // fallback to remote URL
      }
      entry.localUrl = localUrl;
      recordAiCallLog({
        userId: entry.userId,
        userName: req.user.name,
        taskId: entry.projectTaskId,
        taskTitle: '',
        action: 'AI 产品展示短视频',
        modelId: entry.modelId,
        keySource: entry.keySource,
        executionMode: 'live',
        status: 'success',
        latencyMs: Date.now() - entry.createdAt,
        promptSummary: entry.prompt,
        resultUrl: localUrl,
      });
      return res.json({
        ok: true,
        status: 'succeeded',
        progress: 100,
        videoUrl: localUrl,
        modelUsed: entry.modelLabel,
      });
    }

    if (rawStatus === 'failed' || rawStatus === 'error' || rawStatus === 'cancelled' || rawStatus === 'expired') {
      const reason =
        data?.error?.message ||
        data?.data?.task_status_msg ||
        data?.message ||
        '云端视频生成失败，请调整镜头描述后重试';
      videoTaskRegistry.delete(upstreamTaskId);
      return res.json({ ok: false, status: 'failed', error: reason });
    }

    const elapsedSec = Math.round((Date.now() - entry.createdAt) / 1000);
    const estProgress = Math.min(92, Math.max(12, Math.round((elapsedSec / 60) * 85)));
    return res.json({
      ok: true,
      status: rawStatus === 'queued' || rawStatus === 'submitted' ? 'queued' : 'processing',
      progress: Number(data?.progress) || estProgress,
      modelUsed: entry.modelLabel,
    });
  } catch (err) {
    return res.status(502).json({
      ok: false,
      status: 'processing',
      error: err instanceof Error ? err.message : '轮询视频状态暂时超时，继续重试中',
    });
  }
});

app.post('/api/ai/3d', requireAuth, async (req, res) => {
  const { modelId = 'rocoai', prompt = '', imageUrl = '' } = req.body || {};
  const resolved = resolveExecutionKey(req.user.id, modelId);
  if (!resolved?.activeKey || !resolved?.endpoint) {
    return res.status(503).json({
      error: `尚未在「模型中心」配置 ${resolved?.model?.shortName || 'Roco-ai / 3D'} 建模引擎的 API Key。当前可直接使用「导出 GLB / OBJ」输出本地 3D 预演模型，或配置 Key 后提交云端 AI 网格建模。`,
      needsKey: true,
    });
  }
  try {
    await assertSafeOutboundUrlResolved(resolved.endpoint);
    const resp = await fetch(resolved.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${resolved.activeKey}` },
      body: JSON.stringify({ model: resolved.modelVersion || undefined, prompt, image_url: imageUrl }),
      signal: AbortSignal.timeout(25000),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return res.status(resp.status).json({ error: data?.error?.message || data?.message || `云端 3D 接口返回 ${resp.status}` });
    }
    res.json({ ok: true, taskId: data?.id || data?.task_id || data?.data?.task_id || '', modelUrl: data?.model_url || data?.data?.model_url || '', raw: data });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : '云端 3D 接口连接失败' });
  }
});

// Production SPA serving (for Baota Linux Panel / single-process deployment)
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get(/^(?!\/api\/|\/uploads\/).*/, (_req, res) => {
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

// Global JSON error handler (clean Chinese message for Multer limits, bad JSON, etc.)
app.use((err, _req, res, _next) => {
  if (err?.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: '上传文件过大（单文件上限 25MB）' });
  }
  const msg = err instanceof Error ? err.message : '服务器内部错误';
  return res.status(400).json({ error: msg });
});

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`[博韵云创后端] SQLite + AI 网关已启动：http://127.0.0.1:${PORT} (Node ${process.versions.node})`);
});

// Graceful shutdown for Baota / PM2 / systemd restarts: flush SQLite WAL cleanly
let shuttingDown = false;
function gracefulShutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[博韵云创后端] 收到 ${signal}，正在平滑关闭服务并落盘 SQLite WAL...`);
  server.close(() => {
    try {
      db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
      db.close();
    } catch {
      // ignore
    }
    process.exit(0);
  });
  setTimeout(() => {
    try {
      db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
      db.close();
    } catch {
      // ignore
    }
    process.exit(0);
  }, 4000).unref();
}
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
