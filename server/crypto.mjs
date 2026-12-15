import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
const KEY_FILE = path.join(DATA_DIR, '.master.key');

let cachedMasterKey = null;

function getMasterKey() {
  if (cachedMasterKey) return cachedMasterKey;
  if (process.env.BOYUN_MASTER_KEY) {
    cachedMasterKey = crypto.createHash('sha256').update(process.env.BOYUN_MASTER_KEY).digest();
    return cachedMasterKey;
  }
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(KEY_FILE)) {
    const raw = fs.readFileSync(KEY_FILE, 'utf8').trim();
    if (raw.length === 64) {
      cachedMasterKey = Buffer.from(raw, 'hex');
      return cachedMasterKey;
    }
  }
  const fresh = crypto.randomBytes(32);
  fs.writeFileSync(KEY_FILE, fresh.toString('hex'), { mode: 0o600 });
  cachedMasterKey = fresh;
  return cachedMasterKey;
}

export function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(plain), salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(plain, stored) {
  if (!stored) return false;
  if (!stored.startsWith('scrypt:')) {
    return plain === stored;
  }
  const [, salt, hashHex] = stored.split(':');
  if (!salt || !hashHex) return false;
  const derived = crypto.scryptSync(String(plain), salt, 64);
  const expected = Buffer.from(hashHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function encryptSecret(plaintext) {
  if (!plaintext || !String(plaintext).trim()) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getMasterKey(), iv);
  const encrypted = Buffer.concat([cipher.update(String(plaintext).trim(), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSecret(stored) {
  if (!stored) return '';
  if (!stored.startsWith('enc:v1:')) return stored;
  try {
    const [, , ivHex, tagHex, dataHex] = stored.split(':');
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      getMasterKey(),
      Buffer.from(ivHex, 'hex')
    );
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return '';
  }
}

export function maskSecret(plaintext) {
  if (!plaintext || !plaintext.trim()) return '';
  const s = plaintext.trim();
  if (s.length <= 8) return `${s.slice(0, 2)}••••${s.slice(-2)}`;
  return `${s.slice(0, 4)}••••••••${s.slice(-4)}`;
}

export function generateSessionToken() {
  return crypto.randomBytes(32).toString('hex');
}

const CAPTCHA_CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export function createSvgCaptcha() {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += CAPTCHA_CHARS[crypto.randomInt(0, CAPTCHA_CHARS.length)];
  }
  const palette = ['#135B56', '#9A6B2F', '#2B4C7E', '#8E3B2E', '#4F4278'];
  const charsSvg = code
    .split('')
    .map((ch, idx) => {
      const x = 18 + idx * 24 + crypto.randomInt(-2, 3);
      const y = 27 + crypto.randomInt(-3, 4);
      const rot = crypto.randomInt(-18, 19);
      const color = palette[crypto.randomInt(0, palette.length)];
      return `<text x="${x}" y="${y}" fill="${color}" font-family="Georgia,serif" font-size="22" font-weight="700" transform="rotate(${rot} ${x} ${y})">${ch}</text>`;
    })
    .join('');

  const lines = Array.from({ length: 4 }, () => {
    const x1 = crypto.randomInt(0, 30);
    const y1 = crypto.randomInt(4, 34);
    const x2 = crypto.randomInt(85, 118);
    const y2 = crypto.randomInt(4, 34);
    const c = palette[crypto.randomInt(0, palette.length)];
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${c}" stroke-opacity="0.28" stroke-width="1.2"/>`;
  }).join('');

  const dots = Array.from({ length: 18 }, () => {
    const cx = crypto.randomInt(4, 114);
    const cy = crypto.randomInt(4, 34);
    return `<circle cx="${cx}" cy="${cy}" r="1" fill="#135B56" fill-opacity="0.2"/>`;
  }).join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="118" height="38" viewBox="0 0 118 38"><rect width="118" height="38" rx="8" fill="#FAF8F4"/>${lines}${dots}${charsSvg}</svg>`;
  return {
    id: crypto.randomUUID(),
    code,
    svgDataUrl: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`,
  };
}
