import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { UPLOADS_DIR } from './db.mjs';

const ALLOWED_DATA_URL_MIMES = new Map([
  ['image/png', 'png'],
  ['image/jpeg', 'jpg'],
  ['image/jpg', 'jpg'],
  ['image/webp', 'webp'],
  ['image/gif', 'gif'],
]);
const MAX_UPLOAD_BYTES = 20 * 1024 * 1024; // 20MB hard cap

function sanitizeUploadPrefix(prefix, fallback = 'gen') {
  const cleaned = String(prefix || fallback)
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 24);
  return cleaned || fallback;
}

/**
 * Save a data URL (image/png, image/jpeg, image/webp, image/gif) to server/uploads safely.
 */
export function saveDataUrlToUploads(dataUrl, prefix = 'gen') {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl || '');
  if (!match) return null;
  const mime = match[1].toLowerCase();
  const ext = ALLOWED_DATA_URL_MIMES.get(mime);
  if (!ext) return null; // Reject image/svg+xml and arbitrary MIME types

  const buf = Buffer.from(match[2], 'base64');
  if (buf.length === 0 || buf.length > MAX_UPLOAD_BYTES) return null;

  const safePrefix = sanitizeUploadPrefix(prefix, 'gen');
  const filename = `${safePrefix}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
  const uploadsRoot = path.resolve(UPLOADS_DIR);
  const fullPath = path.resolve(uploadsRoot, filename);
  if (!fullPath.startsWith(uploadsRoot + path.sep)) {
    throw new Error('非法文件存储路径');
  }
  fs.writeFileSync(fullPath, buf);
  return `/uploads/${filename}`;
}

/**
 * Check whether an IPv4 address string falls into loopback, private, link-local, or cloud metadata ranges.
 */
function isPrivateOrReservedIpv4(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 AWS/GCP/Azure link-local & metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT + Alibaba Cloud 100.100.100.200 metadata
  if (a >= 224) return true; // multicast & reserved
  return false;
}

/**
 * Check whether an IPv6 address (including IPv4-mapped ::ffff:x.x.x.x / ::ffff:xxxx:xxxx) is private/reserved.
 */
function isPrivateOrReservedIp(rawIp) {
  const ip = String(rawIp || '').toLowerCase().replace(/^\[|\]$/g, '').split('%')[0];
  if (!ip) return true;
  if (net.isIPv4(ip)) return isPrivateOrReservedIpv4(ip);
  if (net.isIPv6(ip)) {
    if (ip === '::' || ip === '::1' || ip === '0:0:0:0:0:0:0:0' || ip === '0:0:0:0:0:0:0:1') {
      return true;
    }
    // IPv4-mapped IPv6 dotted form: ::ffff:127.0.0.1
    const v4MappedDotted = /(?:^|:)ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
    if (v4MappedDotted) return isPrivateOrReservedIpv4(v4MappedDotted[1]);
    // IPv4-mapped IPv6 hex form (WHATWG URL normalizes ::ffff:127.0.0.1 -> ::ffff:7f00:1)
    const v4MappedHex = /(?:^|:)ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(ip);
    if (v4MappedHex) {
      const hi = parseInt(v4MappedHex[1], 16);
      const lo = parseInt(v4MappedHex[2], 16);
      const v4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
      return isPrivateOrReservedIpv4(v4);
    }
    // Unique local (fc00::/7), link-local (fe80::/10), multicast (ff00::/8)
    if (/^(fc|fd|fe[89ab]|ff)/i.test(ip)) return true;
    return false;
  }
  return false;
}

/**
 * Download a remote image URL returned by an AI provider safely (SSRF-checked, size-capped, MIME-verified).
 */
export async function downloadRemoteImageToUploads(url, prefix = 'ai') {
  let currentUrl = await assertSafeOutboundUrlResolved(url);
  let res = null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    for (let hops = 0; hops < 3; hops++) {
      res = await fetch(currentUrl, { redirect: 'manual', signal: controller.signal });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) throw new Error('远端图片重定向地址缺失');
        currentUrl = await assertSafeOutboundUrlResolved(new URL(loc, currentUrl).toString());
        continue;
      }
      break;
    }
    if (!res || !res.ok) throw new Error(`下载生成图片失败 (${res?.status || 'network'})`);

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (contentType && (!contentType.startsWith('image/') || contentType.includes('svg'))) {
      throw new Error('安全策略拦截：远端返回非安全图片类型');
    }
    const contentLen = Number(res.headers.get('content-length') || 0);
    if (contentLen > MAX_UPLOAD_BYTES) {
      throw new Error('远端生成图片超出 20MB 体积上限');
    }

    const chunks = [];
    let total = 0;
    if (res.body) {
      for await (const chunk of res.body) {
        total += chunk.byteLength;
        if (total > MAX_UPLOAD_BYTES) {
          throw new Error('远端生成图片超出 20MB 体积上限');
        }
        chunks.push(chunk);
      }
    }
    const buf = chunks.length > 0 ? Buffer.concat(chunks) : Buffer.from(await res.arrayBuffer());
    if (buf.length === 0 || buf.length > MAX_UPLOAD_BYTES) {
      throw new Error('远端图片内容为空或超出限制');
    }

    const ext =
      contentType.includes('jpeg') || contentType.includes('jpg')
        ? 'jpg'
        : contentType.includes('webp')
          ? 'webp'
          : 'png';
    const safePrefix = sanitizeUploadPrefix(prefix, 'ai');
    const filename = `${safePrefix}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
    const uploadsRoot = path.resolve(UPLOADS_DIR);
    const fullPath = path.resolve(uploadsRoot, filename);
    if (!fullPath.startsWith(uploadsRoot + path.sep)) {
      throw new Error('非法文件存储路径');
    }
    fs.writeFileSync(fullPath, buf);
    return `/uploads/${filename}`;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * LiblibAI OpenAPI helpers: HMAC-SHA1 URL signing, UUID validation, and official Ultra / ComfyUI execution.
 */
const LIBLIB_ULTRA_TEXT2IMG_TEMPLATE = '5d7e67009b344550bc1aa6ccbfa1d7f4';
const LIBLIB_ULTRA_IMG2IMG_TEMPLATE = '07e00af4fc464c7ab55ff906f8acf1b7';

function isOfficialLiblibEngine(modelId, protocol, endpoint) {
  return (modelId === 'liblib' || protocol === 'liblib') && /liblib/i.test(endpoint || '');
}

function isValidLiblibUuid(val) {
  const s = String(val || '').trim();
  if (!s || s.includes('@')) return false;
  return (
    /^[0-9a-f]{32}$/i.test(s) ||
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)
  );
}

function buildLiblibSignedUrl(endpointUrl, accessKey, secretKey) {
  const u = new URL(endpointUrl);
  const timestamp = String(Date.now());
  const signatureNonce = crypto.randomBytes(8).toString('hex');
  const content = `${u.pathname}&${timestamp}&${signatureNonce}`;
  const hmac = crypto
    .createHmac('sha1', secretKey || accessKey)
    .update(content)
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  u.searchParams.set('AccessKey', accessKey);
  u.searchParams.set('Signature', hmac);
  u.searchParams.set('Timestamp', timestamp);
  u.searchParams.set('SignatureNonce', signatureNonce);
  return u.toString();
}

function resolveLiblibImageSize(aspectRatio) {
  switch (aspectRatio) {
    case '4:3':
      return { width: 1536, height: 1152 };
    case '3:4':
      return { width: 1152, height: 1536 };
    case '16:9':
      return { width: 1664, height: 960 };
    default:
      return { width: 1536, height: 1536 };
  }
}

function resolveLiblibAspectRatio(aspectRatio) {
  switch (aspectRatio) {
    case '3:4':
      return 'portrait';
    case '16:9':
    case '4:3':
      return 'landscape';
    default:
      return 'square';
  }
}

async function executeLiblibImageCall({
  endpoint,
  activeKey,
  activeSecret,
  workflowId,
  prompt,
  aspectRatio = '1:1',
  publicSourceImageUrl = '',
  isLineart = false,
  strictReference = false,
  prefix = 'liblib',
  signal,
}) {
  if (!activeSecret || !activeSecret.trim()) {
    throw new Error('Liblib 官方接口需要同时填写 Access Key (AK) 和 Secret Key (SK)，请在「模型中心」补全 SK');
  }
  const cleanKey = activeKey.trim();
  const cleanSecret = activeSecret.trim();
  const cleanPrompt = String(prompt || '').trim().slice(0, 2000) || 'museum cultural creative product design, studio lighting';
  const imageSize = resolveLiblibImageSize(aspectRatio);
  const presetRatio = resolveLiblibAspectRatio(aspectRatio);
  const validWorkflowUuid = isValidLiblibUuid(workflowId) ? String(workflowId).trim() : '';

  const submitLiblib = async (targetEndpoint, payload) => {
    const signedUrl = buildLiblibSignedUrl(targetEndpoint, cleanKey, cleanSecret);
    const resp = await fetch(signedUrl, {
      method: 'POST',
      redirect: 'error',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    });
    const data = await resp.json().catch(() => ({}));
    const code = typeof data?.code === 'number' ? data.code : resp.ok ? 0 : resp.status;
    if (!resp.ok || code !== 0) {
      const msg = data?.msg || data?.message || `HTTP ${resp.status}`;
      const err = new Error(`Liblib 接口返回错误（code ${code}）：${msg}`);
      err.liblibCode = code;
      err.liblibMsg = msg;
      throw err;
    }
    return data;
  };

  const isFatalLiblibAuthOrQuotaError = (err) => {
    const msg = String(err?.liblibMsg || err?.message || '');
    return /签名|AccessKey|SecretKey|鉴权|余额|积分|算力|signature|unauthorized|insufficient/i.test(msg);
  };

  let submitData = null;
  let usedStatusPath = '/api/generate/webui/status';
  let usedImg2Img = false;
  let usedModelLabel = 'Liblib Star-3 Ultra';
  let lastRefErrMsg = '';

  if (validWorkflowUuid && /\/comfyui\//i.test(endpoint)) {
    // Explicit user-supplied ComfyUI Workflow UUID
    submitData = await submitLiblib(endpoint, {
      templateUuid: validWorkflowUuid,
      generateParams: {
        prompt: cleanPrompt,
        imgCount: 1,
      },
    });
    usedStatusPath = '/api/generate/comfyui/status';
    usedModelLabel = 'Liblib ComfyUI 工作流';
  } else {
    const hasPublicRef = Boolean(publicSourceImageUrl && /^https?:\/\//i.test(publicSourceImageUrl));
    const requireRefLock = Boolean(isLineart || strictReference);

    if (requireRefLock && !hasPublicRef) {
      throw new Error(
        'Liblib 参考图锁图需要公网可访问的图片地址（当前未能获取本服务的公网访问地址），已中止以避免脱离原图生成无关画面'
      );
    }

    if (hasPublicRef) {
      const text2imgUrl = new URL('/api/generate/webui/text2img/ultra', endpoint).toString();
      const img2imgUrl = new URL('/api/generate/webui/img2img/ultra', endpoint).toString();

      // Build ordered reference-conditioned attempts (lineart prefers ControlNet line first; general img2img prefers img2img/ultra first)
      const refAttempts = isLineart
        ? [
            {
              label: 'Liblib Star-3 Ultra (ControlNet 线稿锁图)',
              url: text2imgUrl,
              payload: {
                templateUuid: LIBLIB_ULTRA_TEXT2IMG_TEMPLATE,
                generateParams: {
                  prompt: cleanPrompt,
                  aspectRatio: presetRatio,
                  imgCount: 1,
                  steps: 30,
                  controlnet: {
                    controlType: 'line',
                    controlImage: publicSourceImageUrl,
                  },
                },
              },
            },
            {
              label: 'Liblib Star-3 Ultra (图生图+线稿锁图)',
              url: img2imgUrl,
              payload: {
                templateUuid: LIBLIB_ULTRA_IMG2IMG_TEMPLATE,
                generateParams: {
                  prompt: cleanPrompt,
                  sourceImage: publicSourceImageUrl,
                  imgCount: 1,
                  controlnet: {
                    controlType: 'line',
                    controlImage: publicSourceImageUrl,
                  },
                },
              },
            },
            {
              label: 'Liblib Star-3 Ultra (图生图)',
              url: img2imgUrl,
              payload: {
                templateUuid: LIBLIB_ULTRA_IMG2IMG_TEMPLATE,
                generateParams: {
                  prompt: cleanPrompt,
                  sourceImage: publicSourceImageUrl,
                  imgCount: 1,
                },
              },
            },
          ]
        : [
            {
              label: 'Liblib Star-3 Ultra (图生图+深度锁图)',
              url: img2imgUrl,
              payload: {
                templateUuid: LIBLIB_ULTRA_IMG2IMG_TEMPLATE,
                generateParams: {
                  prompt: cleanPrompt,
                  sourceImage: publicSourceImageUrl,
                  imgCount: 1,
                  controlnet: {
                    controlType: 'depth',
                    controlImage: publicSourceImageUrl,
                  },
                },
              },
            },
            {
              label: 'Liblib Star-3 Ultra (图生图)',
              url: img2imgUrl,
              payload: {
                templateUuid: LIBLIB_ULTRA_IMG2IMG_TEMPLATE,
                generateParams: {
                  prompt: cleanPrompt,
                  sourceImage: publicSourceImageUrl,
                  imgCount: 1,
                },
              },
            },
            {
              label: 'Liblib Star-3 Ultra (ControlNet 线稿锁图)',
              url: text2imgUrl,
              payload: {
                templateUuid: LIBLIB_ULTRA_TEXT2IMG_TEMPLATE,
                generateParams: {
                  prompt: cleanPrompt,
                  aspectRatio: presetRatio,
                  imgCount: 1,
                  steps: 30,
                  controlnet: {
                    controlType: 'line',
                    controlImage: publicSourceImageUrl,
                  },
                },
              },
            },
          ];

      for (const attempt of refAttempts) {
        try {
          submitData = await submitLiblib(attempt.url, attempt.payload);
          usedImg2Img = true;
          usedModelLabel = attempt.label;
          console.log(`[Liblib] 参考图锁图提交成功: ${attempt.label}`);
          break;
        } catch (imgErr) {
          lastRefErrMsg = String(imgErr?.liblibMsg || imgErr?.message || '未知错误');
          console.warn(`[Liblib] ${attempt.label} 未成功: ${lastRefErrMsg}`);
          if (isFatalLiblibAuthOrQuotaError(imgErr)) {
            throw imgErr;
          }
        }
      }

      // NEVER silently fall back to blind text2img when reference locking is required!
      if (!submitData && requireRefLock) {
        throw new Error(
          `Liblib 参考图锁图通道未成功（${lastRefErrMsg || '云端无法读取参考图'}）。为避免脱离原图乱画，已中止并拒绝退回纯文生图，请重试或检查服务器公网访问`
        );
      }
    }

    if (!submitData) {
      const text2imgUrl = new URL('/api/generate/webui/text2img/ultra', endpoint).toString();
      submitData = await submitLiblib(text2imgUrl, {
        templateUuid: LIBLIB_ULTRA_TEXT2IMG_TEMPLATE,
        generateParams: {
          prompt: cleanPrompt,
          imageSize,
          imgCount: 1,
          steps: 30,
        },
      });
    }
  }

  let remoteUrl = submitData?.data?.images?.[0]?.imageUrl || submitData?.data?.url || '';
  const genUuid = submitData?.data?.generateUuid || '';

  if (!remoteUrl && genUuid) {
    const primaryStatusUrl = new URL(usedStatusPath, endpoint).toString();
    const fallbackStatusUrl = new URL('/api/generate/webui/status', endpoint).toString();
    for (let attempt = 0; attempt < 30; attempt++) {
      await new Promise((r) => setTimeout(r, 3000));
      let pollData = null;
      for (const stUrl of primaryStatusUrl === fallbackStatusUrl ? [primaryStatusUrl] : [primaryStatusUrl, fallbackStatusUrl]) {
        const pollSigned = buildLiblibSignedUrl(stUrl, cleanKey, cleanSecret);
        const pollResp = await fetch(pollSigned, {
          method: 'POST',
          redirect: 'error',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ generateUuid: genUuid }),
          signal,
        });
        const parsed = await pollResp.json().catch(() => ({}));
        if (pollResp.ok && (parsed?.code === 0 || parsed?.data)) {
          pollData = parsed;
          break;
        }
      }
      if (!pollData) continue;
      const imgUrl = pollData?.data?.images?.[0]?.imageUrl || pollData?.data?.url;
      if (imgUrl) {
        remoteUrl = imgUrl;
        break;
      }
      const st = Number(pollData?.data?.generateStatus ?? pollData?.data?.status);
      if (st === 6 || st === 7) {
        throw new Error(pollData?.data?.generateMsg || pollData?.msg || 'Liblib 云端任务生成失败，请调整描述后重试');
      }
    }
  }

  if (!remoteUrl) {
    throw new Error(
      genUuid
        ? `Liblib 云端任务生成超时（ID: ${genUuid}），当前队列较忙，请稍后点「重试」`
        : submitData?.msg || 'Liblib 接口未返回图片结果，请核对 AK/SK 余额与权限'
    );
  }

  return {
    imageUrl: await downloadRemoteImageToUploads(remoteUrl, prefix),
    referenceConditioned: usedImg2Img,
    modelUsed: usedModelLabel,
  };
}

/**
 * Prevent SSRF against localhost, private LANs, IPv4-mapped IPv6, CGNAT, and cloud metadata IPs.
 */
export function assertSafeOutboundUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Endpoint URL 格式无效');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('仅支持 http:// 或 https:// 协议');
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost') ||
    isPrivateOrReservedIp(host)
  ) {
    throw new Error('安全策略拦截：禁止访问内网或本机保留地址');
  }
  return parsed.toString();
}

/**
 * Async SSRF guard: validates URL syntax/literal IP AND resolves DNS records to prevent DNS rebinding to LAN/metadata IPs.
 */
export async function assertSafeOutboundUrlResolved(rawUrl) {
  const safe = assertSafeOutboundUrl(rawUrl);
  const parsed = new URL(safe);
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (net.isIP(host)) return safe;
  try {
    const records = await dns.lookup(host, { all: true });
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        throw new Error('安全策略拦截：目标域名解析至内网或保留地址');
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('安全策略拦截')) throw err;
  }
  return safe;
}

/**
 * Auto-normalizes any OpenAI-compatible Base URL or full endpoint URL to the requested route.
 * Users can paste either `https://api.siliconflow.cn/v1` OR `https://api.siliconflow.cn/v1/chat/completions`.
 */
function resolveCompatibleRoute(endpoint, targetPath) {
  const clean = String(endpoint || '').trim().replace(/\/+$/, '');
  if (!clean) return '';
  if (clean.endsWith(targetPath)) return clean;
  // Replace known sibling or truncated paths (e.g. /v1/chat, /v1/images, /about)
  const siblingPattern = /\/(chat\/completions|chat|images\/generations|images\/edits|images|models|about)$/;
  if (siblingPattern.test(clean)) {
    const base = clean.replace(siblingPattern, '');
    if (/\/(v\d+|v\d+beta\/openai|openai|compatible-mode\/v1|api\/v\d+)$/i.test(base)) {
      return `${base}${targetPath}`;
    }
    return `${base}/v1${targetPath}`;
  }
  // If user pasted a bare base URL ending in /v1, /v3, /openai, /api/v1, append targetPath
  if (/\/(v\d+|v\d+beta\/openai|openai|compatible-mode\/v1|api\/v\d+)$/i.test(clean)) {
    return `${clean}${targetPath}`;
  }
  // If user pasted a bare domain like https://oneapi.company.com, append /v1 + targetPath
  try {
    const u = new URL(clean);
    if (!u.pathname || u.pathname === '/') {
      return `${clean}/v1${targetPath}`;
    }
  } catch {
    // keep as-is
  }
  return clean;
}

const liveModelsCache = new Map();
const LIVE_MODELS_TTL_MS = 5 * 60 * 1000;

function isRateLimitError(resp, data) {
  const msg = String(data?.error?.message || data?.message || '');
  return resp?.status === 429 || /rate limit|request limit|too many requests|频控/i.test(msg);
}

/**
 * Fetch live available models from an OpenAI-compatible / Volcengine Ark / relay provider
 * when a valid API key is configured. Cached for 5 minutes to protect upstream RPM quotas!
 */
export async function fetchProviderLiveModels({ modelId, endpoint, apiKey, protocol }) {
  if (!apiKey || !apiKey.trim() || !endpoint) return [];
  if ((modelId === 'liblib' || protocol === 'liblib') && /liblib/i.test(endpoint || '')) return [];

  const modelsUrl = resolveCompatibleRoute(endpoint, '/models');
  if (!modelsUrl || !modelsUrl.endsWith('/models')) return [];

  const cacheKey = `${modelId}::${modelsUrl}::${apiKey.trim().slice(-8)}`;
  const cached = liveModelsCache.get(cacheKey);
  if (cached && Date.now() - cached.at < LIVE_MODELS_TTL_MS) {
    return cached.list;
  }

  try {
    await assertSafeOutboundUrlResolved(modelsUrl);
  } catch {
    return [];
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const resp = await fetch(modelsUrl, {
      method: 'GET',
      redirect: 'error',
      headers: { Authorization: `Bearer ${apiKey.trim()}` },
      signal: controller.signal,
    });
    if (!resp.ok) {
      if (resp.status === 429 && cached?.list) return cached.list;
      return [];
    }
    const json = await resp.json().catch(() => null);
    const list = Array.isArray(json?.data)
      ? json.data
      : Array.isArray(json?.models)
        ? json.models
        : [];
    const parsed = list
      .map((item) => String(item?.id || item?.name || '').trim())
      .filter(Boolean)
      .slice(0, 60);
    liveModelsCache.set(cacheKey, { at: Date.now(), list: parsed });
    return parsed;
  } catch {
    return cached?.list || [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Test real outbound HTTP connectivity to a configured provider endpoint.
 */
export async function testProviderConnectivity({ modelId, protocol, endpoint, apiKey, secretKey, modelVersion }) {
  const started = Date.now();
  try {
    await assertSafeOutboundUrlResolved(endpoint);
  } catch (err) {
    return { ok: false, latencyMs: 0, message: err instanceof Error ? err.message : 'Endpoint 地址无效' };
  }
  if (!apiKey || !apiKey.trim()) {
    return {
      ok: false,
      latencyMs: 0,
      message: '尚未填写 API Key（请在输入框填入正式 Key 后保存并校验）',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    let targetUrl = endpoint;
    const headers = { 'Content-Type': 'application/json' };
    let body = null;
    let method = 'POST';

    if (isOfficialLiblibEngine(modelId, protocol, endpoint)) {
      if (!secretKey || !secretKey.trim()) {
        return {
          ok: false,
          latencyMs: 0,
          message: 'Liblib 官方接口需要同时填写 Access Key (AK) 和 Secret Key (SK)',
        };
      }
      // Query read-only /api/generate/webui/status (0 credit cost) to verify REAL HMAC-SHA1 AK/SK signature!
      const statusUrl = new URL('/api/generate/webui/status', endpoint).toString();
      targetUrl = buildLiblibSignedUrl(statusUrl, apiKey.trim(), secretKey.trim());
      body = JSON.stringify({ generateUuid: '00000000000000000000000000000000' });
    } else {
      headers.Authorization = `Bearer ${apiKey.trim()}`;
      const modelsProbe = resolveCompatibleRoute(endpoint, '/models');
      if (modelsProbe && modelsProbe.endsWith('/models')) {
        targetUrl = modelsProbe;
        method = 'GET';
      } else {
        targetUrl = endpoint;
        method = 'GET';
      }
    }

    const resp = await fetch(targetUrl, {
      method,
      redirect: 'error',
      headers,
      body: method === 'POST' ? body : undefined,
      signal: controller.signal,
    });
    const latencyMs = Date.now() - started;

    if (isOfficialLiblibEngine(modelId, protocol, endpoint)) {
      const json = await resp.json().catch(() => ({}));
      const msg = String(json?.msg || json?.message || '');
      const code = typeof json?.code === 'number' ? json.code : resp.status;
      if (
        resp.status === 401 ||
        resp.status === 403 ||
        code === 401 ||
        code === 403 ||
        code === 100001 ||
        code === 100004 ||
        /签名|AccessKey|SecretKey|鉴权|无效|不匹配|signature|unauthorized|invalid.*key/i.test(msg)
      ) {
        return {
          ok: false,
          latencyMs,
          message: `Liblib 鉴权失败（${msg || `code ${code}`}），请点击输入框右侧小眼睛核对 AK 与 SK 是否正确`,
        };
      }
      if (resp.ok || resp.status === 400 || resp.status === 422) {
        return {
          ok: true,
          latencyMs,
          message: `Liblib 官方网关与 AK/SK 签名校验通过（延迟 ${latencyMs}ms）`,
        };
      }
      return {
        ok: false,
        latencyMs,
        message: `Liblib 网关返回 HTTP ${resp.status}（${msg || '请核对接口地址'}）`,
      };
    }

    if (resp.status === 401 || resp.status === 403) {
      return {
        ok: false,
        latencyMs,
        message: `网关已连通但鉴权失败（HTTP ${resp.status}），请检查 API Key / Secret 是否正确`,
      };
    }
    if (resp.ok || resp.status === 400 || resp.status === 422) {
      return {
        ok: true,
        latencyMs,
        message: `真实网关连通成功（HTTP ${resp.status} · 延迟 ${latencyMs}ms）`,
      };
    }
    return {
      ok: false,
      latencyMs,
      message: `远端接口返回 HTTP ${resp.status}（延迟 ${latencyMs}ms），请核对 Endpoint 路径`,
    };
  } catch (err) {
    const latencyMs = Date.now() - started;
    return {
      ok: false,
      latencyMs,
      message: `网络请求失败：${err?.name === 'AbortError' ? '连接超时（10s）' : err?.message || '无法访问远端地址'}`,
    };
  } finally {
    clearTimeout(timer);
  }
}

function isModelUnavailableError(resp, data) {
  const msg = String(data?.error?.message || data?.message || '');
  return (
    resp?.status === 404 ||
    resp?.status === 503 ||
    (resp?.status === 400 && /model|模型/i.test(msg)) ||
    /模型不存在|已下线|未启用|model.*not.*found|does not exist|unsupported model|no available channel|invalid.*model|not supported/i.test(
      msg
    )
  );
}

async function pickLiveChatModelCandidates({ resolved, requireVision = false }) {
  const { model, endpoint, activeKey, modelVersion } = resolved;
  const isNonChat = (id) =>
    /image|dall|flux|seedream|wanx|whisper|tts|embedding|rerank|moderation|video|seedance|happywan|codex-auto-review|davinci|babbage|realtime|audio-preview/i.test(
      String(id || '')
    );
  const isTextOnly = (id) => /deepseek|o1-mini/i.test(String(id || ''));

  const liveIds = await fetchProviderLiveModels({
    modelId: model?.id || 'chatgpt',
    endpoint,
    apiKey: activeKey,
    protocol: model?.protocol || model?.apiConfig?.protocol,
  }).catch(() => []);

  const liveChatIds = liveIds.filter((id) => !isNonChat(id));
  const preferredChatIds = requireVision
    ? [
        ...liveChatIds.filter((id) => !isTextOnly(id)),
        ...liveChatIds.filter((id) => isTextOnly(id)),
      ]
    : liveChatIds;

  const rankChat = (id) => {
    const s = String(id || '').toLowerCase();
    if (/gpt-6\.3|gpt-5\.4|gpt-5\.2|gpt-5(?!-mini)|claude-opus-5|claude-opus-4|gemini-4-neon|gemini-3-pro/.test(s)) return 0;
    if (/gpt-6\.2|gpt-4\.1(?!-mini)|gpt-4o(?!-mini)|claude-sonnet|gemini-2\.5-pro|gemini-2\.5-flash/.test(s)) return 1;
    if (/gpt-6|gpt-4|qwen3|qwen-max|qwen-vl|kimi|glm-4|deepseek-v|deepseek-chat/.test(s)) return 2;
    return 3;
  };
  const rankedLive = [...preferredChatIds].sort((a, b) => rankChat(a) - rankChat(b));

  const candidates = [];
  let requested = String(modelVersion || '').trim();
  if (requested === 'deepseek-v4') requested = 'deepseek-v4-pro';
  if (requested === 'deepseek-v4-1-flash') requested = 'deepseek-flash';

  if (requested && !isNonChat(requested) && (rankedLive.length === 0 || rankedLive.includes(requested))) {
    candidates.push(requested);
  }
  for (const id of rankedLive) {
    if (!candidates.includes(id)) candidates.push(id);
  }
  if (requested && !isNonChat(requested) && !candidates.includes(requested)) {
    candidates.push(requested);
  }
  if (candidates.length === 0) {
    candidates.push('gpt-4o', 'gpt-6.3-astra', 'gpt-4.1');
  }
  return candidates.slice(0, 5);
}

/**
 * Real chat completion (OpenAI / Volcengine Ark compatible) with graceful domain fallback when no Key is configured.
 */
export async function executeLiveChat({ resolved, systemPrompt, messages }) {
  if (!resolved?.activeKey) {
    return null;
  }
  const { endpoint, activeKey, timeoutSec } = resolved;
  const chatUrl = await assertSafeOutboundUrlResolved(resolveCompatibleRoute(endpoint, '/chat/completions'));
  const safeMessages = Array.isArray(messages)
    ? messages
        .filter((m) => m && typeof m === 'object' && typeof m.content === 'string')
        .slice(-30)
        .map((m) => ({
          role: m.role === 'assistant' ? 'assistant' : 'user',
          content: m.content.slice(0, 8000),
        }))
    : [];

  const chatCandidates = await pickLiveChatModelCandidates({ resolved, requireVision: false });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(timeoutSec || 65, 65) * 1000);
  const sendChatRequest = async (modelToUse) => {
    const resp = await fetch(chatUrl, {
      method: 'POST',
      redirect: 'error',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${activeKey}`,
      },
      body: JSON.stringify({
        model: modelToUse,
        messages: [
          { role: 'system', content: String(systemPrompt || '').slice(0, 4000) },
          ...safeMessages,
        ],
        temperature: 0.7,
      }),
      signal: controller.signal,
    });
    const data = await resp.json().catch(() => ({}));
    return { resp, data };
  };

  try {
    let resp = null;
    let data = {};
    for (const cand of chatCandidates) {
      ({ resp, data } = await sendChatRequest(cand));
      if (resp.ok) break;
      const errMsg = String(data?.error?.message || '');
      const supportedMatch = errMsg.match(/supported API model names are\s+([^.]+?)(?:,\s*but you passed|\.)/i);
      if (supportedMatch) {
        const listed = supportedMatch[1].split(',').map((s) => s.trim()).filter(Boolean);
        const preferred = listed.find((c) => /pro|reasoner/i.test(c)) || listed[0];
        if (preferred && preferred !== cand) {
          ({ resp, data } = await sendChatRequest(preferred));
          if (resp.ok) break;
        }
      }
      if (!isModelUnavailableError(resp, data)) break;
    }
    if (!resp?.ok) {
      throw new Error(data?.error?.message || `模型接口返回 HTTP ${resp?.status || 500}`);
    }
    const msg = data?.choices?.[0]?.message || {};
    const reply = typeof msg.content === 'string' ? msg.content.trim() : '';
    const reasoning =
      typeof msg.reasoning_content === 'string'
        ? msg.reasoning_content.trim()
        : typeof msg.reasoning === 'string'
          ? msg.reasoning.trim()
          : '';
    if (!reply && !reasoning) throw new Error('模型未返回有效文本');
    return { reply: reply || reasoning, reasoning };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * True Multimodal Design Agent Orchestrator:
 * Sees the active canvas image + full conversation + project context + selected layer/region,
 * genuinely understands the designer's intent, and returns a structured action plan (chat,
 * segment_layers, lineart, concept, multiview, exploded, packaging, inpaint, batch_suite, review, proofing).
 */
export async function executeLiveAgentOrchestrate({
  resolved,
  systemPrompt,
  messages,
  activeImageBuffer,
  activeImageMime = 'image/jpeg',
}) {
  if (!resolved?.activeKey) return null;
  const { endpoint, activeKey, timeoutSec } = resolved;
  const chatUrl = await assertSafeOutboundUrlResolved(resolveCompatibleRoute(endpoint, '/chat/completions'));

  const chatCandidates = await pickLiveChatModelCandidates({
    resolved,
    requireVision: Boolean(activeImageBuffer),
  });

  const safeHistory = Array.isArray(messages)
    ? messages
        .filter((m) => m && typeof m === 'object' && typeof m.content === 'string')
        .slice(-14)
        .map((m) => ({
          role: m.role === 'assistant' ? 'assistant' : 'user',
          content: m.content.slice(0, 2500),
        }))
    : [];

  const buildMessagesForModel = (modelName) => {
    const supportsVision = !/deepseek/i.test(modelName);
    const apiMessages = [
      { role: 'system', content: String(systemPrompt || '').slice(0, 5000) },
      ...safeHistory,
    ];
    if (supportsVision && activeImageBuffer && apiMessages.length > 1) {
      const lastIdx = apiMessages.length - 1;
      const lastMsg = apiMessages[lastIdx];
      if (lastMsg.role === 'user') {
        const dataUri = `data:${activeImageMime};base64,${activeImageBuffer.toString('base64')}`;
        apiMessages[lastIdx] = {
          role: 'user',
          content: [
            { type: 'text', text: String(lastMsg.content) },
            { type: 'image_url', image_url: { url: dataUri } },
          ],
        };
      }
    }
    return apiMessages;
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(timeoutSec || 65, 65) * 1000);
  try {
    let resp = null;
    let data = {};
    let chosenModel = chatCandidates[0];
    for (const cand of chatCandidates) {
      chosenModel = cand;
      resp = await fetch(chatUrl, {
        method: 'POST',
        redirect: 'error',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeKey}`,
        },
        body: JSON.stringify({
          model: cand,
          messages: buildMessagesForModel(cand),
          temperature: 0.35,
        }),
        signal: controller.signal,
      });
      data = await resp.json().catch(() => ({}));
      if (resp.ok) break;
      // If vision payload rejected by a text-only model, retry same model text-only once
      const errMsg = String(data?.error?.message || data?.message || '');
      if (activeImageBuffer && /image|vision|multimodal|content.*array/i.test(errMsg)) {
        resp = await fetch(chatUrl, {
          method: 'POST',
          redirect: 'error',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${activeKey}`,
          },
          body: JSON.stringify({
            model: cand,
            messages: [
              { role: 'system', content: String(systemPrompt || '').slice(0, 5000) },
              ...safeHistory,
            ],
            temperature: 0.35,
          }),
          signal: controller.signal,
        });
        data = await resp.json().catch(() => ({}));
        if (resp.ok) break;
      }
      if (!isModelUnavailableError(resp, data)) break;
    }
    if (!resp?.ok) {
      throw new Error(data?.error?.message || `智能体编排接口返回 HTTP ${resp?.status || 500}`);
    }
    const msg = data?.choices?.[0]?.message || {};
    const raw = String(msg.content || '').trim();
    const reasoning = String(msg.reasoning_content || msg.reasoning || '').trim();
    const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return {
        decision: {
          action: 'chat',
          reply: raw || reasoning,
          thought: reasoning ? reasoning.split(/\n+/).slice(0, 5) : [],
        },
        modelUsed: chosenModel,
      };
    }
    const parsed = JSON.parse(jsonMatch[0]);
    return {
      decision: {
        action: String(parsed.action || 'chat'),
        reply: String(parsed.reply || '').trim(),
        thought: Array.isArray(parsed.thought)
          ? parsed.thought.map((x) => String(x).trim()).filter(Boolean).slice(0, 6)
          : reasoning
            ? reasoning.split(/\n+/).map((s) => s.trim()).filter(Boolean).slice(0, 5)
            : [],
        imagePrompt: parsed.imagePrompt ? String(parsed.imagePrompt).trim() : '',
        keepPrompt: parsed.keepPrompt ? String(parsed.keepPrompt).trim() : '',
        referenceRole: parsed.referenceRole ? String(parsed.referenceRole).trim() : 'master',
        segmentHint: parsed.segmentHint ? String(parsed.segmentHint).trim() : '',
      },
      modelUsed: chosenModel,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Vision Semantic Object / Part Bounding-Box Detector:
 * Identifies EVERY distinct object / separable component in the canvas image with Chinese labels
 * and [x1, y1, x2, y2] normalized 0..1000 boxes for OpenCV GrabCut true-transparent layer extraction!
 */
export async function executeLiveVisionDetectLayers({
  resolved,
  imageBuffer,
  mimeType = 'image/jpeg',
  instruction = '',
  clickPoint = null,
  regionBox,
}) {
  if (!resolved?.activeKey || !imageBuffer) return null;
  const { endpoint, activeKey, modelVersion, timeoutSec } = resolved;
  const chatUrl = await assertSafeOutboundUrlResolved(resolveCompatibleRoute(endpoint, '/chat/completions'));
  const dataUri = `data:${mimeType};base64,${imageBuffer.toString('base64')}`;

  const visionModel = (await pickLiveChatModelCandidates({ resolved, requireVision: true }))[0];

  const clickHint =
    clickPoint && Number.isFinite(clickPoint.x) && Number.isFinite(clickPoint.y)
      ? `【最关键任务】设计师刚刚用鼠标精准点击了画面坐标 (x=${Math.round(clickPoint.x)}, y=${Math.round(clickPoint.y)})（0~1000 归一化坐标，左上角为 0,0）。请首先准确判断设计师点击处是什么具体器物/部件（例如「提梁鎏金龙纹茶壶」「左侧茶叶罐」「右侧公道杯」「龙形陶塑摆件」「品茗杯」等），将其放在 objects 数组第 0 位，并把 clickedIndex 设为 0！同时顺带把画面里其余独立器物也一并列出在后面，方便设计师下次直接点选。\n`
      : '';

  const regionCoords = regionBox && [regionBox.x, regionBox.y, regionBox.x + regionBox.w, regionBox.y + regionBox.h]
    .map((v) => Math.round(v * 10));
  const promptText = regionCoords
    ? `设计师已框选指定区域 [${regionCoords}]（左上为原点，0~1000 归一化坐标 [x1,y1,x2,y2]）。` +
      `请只识别这个框内的物体或部件，用精准的中文名（3~14字）描述该局部。若圈住耳坠上的一颗珠子，应命名这颗珠子。\n` +
      `只返回一个 JSON 对象，将该部件放在 objects[0]，原样使用给定坐标：` +
      `{"clickedIndex":0,"objects":[{"name":"局部名称","kind":"detail","box":[${regionCoords}]}]}`
    : `你是专业的 Photoshop 图像智能选区（Object Selection）视觉引擎。请仔细观察这张文创设计图，识别画面中的独立前景器物与主要部件（不包含纯背景/桌面）。\n` +
    clickHint +
    (instruction ? `设计师额外要求：${instruction}\n` : '') +
    `规则：\n` +
    `1. 画面里有多个壶、多个杯子、茶叶罐、公道杯、摆件、礼盒或三视图各视角时，必须把**每一个**独立器物分别精准框出来，框体紧贴该物体的真实轮廓边缘（如包含壶嘴、提梁/壶把、底座等完整器物边界）。\n` +
    `2. 如果点击处是单体器物的某一局部（或整件器物），优先框选该独立器物整体；若画面只有单件大器物则可识别其主要物理部件。\n` +
    `3. 坐标严格使用 0~1000 归一化整数 [x1, y1, x2, y2]（x1<x2, y1<y2），最多返回 10 个对象。\n` +
    `仅输出一个合法 JSON 对象（不要 Markdown 围栏或多余解释）：\n` +
    `{"clickedIndex":0,"objects":[{"name":"精准的中文器物名称(3-14字)","kind":"object","box":[x1,y1,x2,y2]}]}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(timeoutSec || 60, 60) * 1000);
  try {
    const resp = await fetch(chatUrl, {
      method: 'POST',
      redirect: 'error',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${activeKey}`,
      },
      body: JSON.stringify({
        model: visionModel,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: promptText },
              { type: 'image_url', image_url: { url: dataUri } },
            ],
          },
        ],
        temperature: 0.2,
      }),
      signal: controller.signal,
    });
    const data = await resp.json().catch(() => ({}));
    if (isRateLimitError(resp, data)) {
      throw new Error('上游接口触发每分钟请求上限（429 频控），请稍等 20~30 秒后重试');
    }
    if (!resp.ok) {
      throw new Error(data?.error?.message || `视觉识别接口返回 HTTP ${resp.status}`);
    }
    const raw = String(data?.choices?.[0]?.message?.content || '').trim();
    const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return { objects: [], clickedIndex: -1, modelUsed: visionModel };
    const parsed = JSON.parse(jsonMatch[0]);
    const objects = Array.isArray(parsed?.objects) ? parsed.objects : [];
    const clickedIndex = Number.isInteger(parsed?.clickedIndex) ? parsed.clickedIndex : 0;
    return { objects, clickedIndex, modelUsed: visionModel };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Multimodal Vision Artifact Analyzer: inspects an uploaded museum artifact / reference photo
 * and returns structured cultural-creative project metadata (artifactName, dynasty, museum,
 * title, category, materials, constraints, brief, colorPalette) as JSON!
 */
export async function executeLiveArtifactVision({ resolved, imageBuffer, mimeType = 'image/jpeg', filename = '' }) {
  if (!resolved?.activeKey || !imageBuffer) return null;
  const { endpoint, activeKey, modelVersion, timeoutSec } = resolved;
  const chatUrl = await assertSafeOutboundUrlResolved(resolveCompatibleRoute(endpoint, '/chat/completions'));
  const dataUri = `data:${mimeType};base64,${imageBuffer.toString('base64')}`;

  const visionModel = (await pickLiveChatModelCandidates({ resolved, requireVision: true }))[0];

  const promptText =
    `请作为资深博物馆文创设计总监，仔细观察这张文物/参考图片（文件名参考：${filename || '未命名'}），` +
    `仅输出一个合法的 JSON 对象（不要任何多余说明或 Markdown 代码块），字段必须完整包含：\n` +
    `{\n` +
    `  "artifactName": "准确的文物名称或器物名称（8-18字，如：元明青花山水楼阁纹梅瓶）",\n` +
    `  "dynasty": "推断朝代或时期（如：明代、南宋、盛唐、新石器时代）",\n` +
    `  "museum": "建议关联馆藏或来源（如：故宫博物院 / 景德镇陶瓷馆藏参考 / 浙江省博物馆）",\n` +
    `  "title": "可直接立项的文创产品项目名称（14-26字，格式：朝代/纹样 · 文创品类名称）",\n` +
    `  "category": "从以下最贴近的一项中选择：冰箱贴 / 金属文创、饰品 / 鎏金耳饰、茶具器物 / 陶瓷摆件、礼盒包装、书签 / 文具礼盒、桌面器物 / 香插镇纸",\n` +
    `  "materials": "建议文创落地材质与工艺（用顿号分隔，15-30字）",\n` +
    `  "constraints": "具体尺寸范围、核心纹样保留要求及 PS/AI 分层交付要求（25-50字）",\n` +
    `  "brief": "结合该图片具体器型、釉色与纹样写 2-3 句专业文创设计方向与目标客群定位（50-100字）",\n` +
    `  "imagePrompt": "一条可直接交给文生图/图生图模型执行的专业中文文创棚拍提示词（包含器型比例、核心纹样、材质釉色、布光展台、8K摄影质感，60-120字）",\n` +
    `  "colorPalette": [{"name": "中文传统色名", "hex": "#RRGGBB"}, {"name": "辅色名", "hex": "#RRGGBB"}, {"name": "点缀色名", "hex": "#RRGGBB"}]\n` +
    `}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(timeoutSec || 105, 105) * 1000);
  try {
    const resp = await fetch(chatUrl, {
      method: 'POST',
      redirect: 'error',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${activeKey}`,
      },
      body: JSON.stringify({
        model: visionModel,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: promptText },
              { type: 'image_url', image_url: { url: dataUri } },
            ],
          },
        ],
        temperature: 0.35,
      }),
      signal: controller.signal,
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data?.error?.message || `识图接口返回 HTTP ${resp.status}`);
    }
    const raw = String(data?.choices?.[0]?.message?.content || '').trim();
    const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error('模型未返回有效 JSON 识别结果');
    const parsed = JSON.parse(jsonMatch[0]);
    return { analysis: parsed, modelUsed: visionModel };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Multimodal Artifact DNA Deconstruction + 4 Master-Grade Cultural-Creative Proposals.
 */
export async function executeLiveArtifactDna({
  resolved,
  imageBuffer,
  mimeType = 'image/jpeg',
  artifactName = '',
  museum = '',
}) {
  if (!resolved?.activeKey || !imageBuffer) return null;
  const { endpoint, activeKey, modelVersion, timeoutSec } = resolved;
  const chatUrl = await assertSafeOutboundUrlResolved(resolveCompatibleRoute(endpoint, '/chat/completions'));
  const dataUri = `data:${mimeType};base64,${imageBuffer.toString('base64')}`;
  const visionModel = (await pickLiveChatModelCandidates({ resolved, requireVision: true }))[0];

  const promptText =
    `你是中国顶级博物馆文创爆款总监（擅长故宫/国博/浙博爆款开发）。请深度解构这张文物图（已知参考：${artifactName || '未命名文物'} / ${museum || '馆藏文物'}），` +
    `仅输出合法 JSON（严禁任何 Markdown 代码块或多余文字）：\n` +
    `{\n` +
    `  "artifactName": "精准文物名（8-18字）",\n` +
    `  "dynasty": "朝代/时期",\n` +
    `  "silhouette": "核心器型与体态特征（15-30字）",\n` +
    `  "culturalStory": "简明优雅的文化寓意与历史亮点（45-90字，可直接给馆长看）",\n` +
    `  "motifs": ["核心可提取纹样1（如昂首行龙）", "纹样2", "纹样3", "纹样4"],\n` +
    `  "colorPalette": [\n` +
    `    {"name": "传统主色名", "hex": "#RRGGBB"},\n` +
    `    {"name": "辅色名", "hex": "#RRGGBB"},\n` +
    `    {"name": "点缀色名", "hex": "#RRGGBB"},\n` +
    `    {"name": "底衬色名", "hex": "#RRGGBB"}\n` +
    `  ],\n` +
    `  "proposals": [\n` +
    `    {\n` +
    `      "id": "p1",\n` +
    `      "name": "雅致国风系列名（4-8字，如：龙跃青云）",\n` +
    `      "category": "主打旗舰品类（如：新中式功夫茶具 / 陶瓷摆件）",\n` +
    `      "material": "核心材质工艺（如：高温青白瓷+古法泥金描边+黑胡桃木）",\n` +
    `      "hook": "一句话设计亮点（15-28字，禁止出现价格或金额）",\n` +
    `      "imagePrompt": "大师级中文文创棚拍出图提示词（严格保留原图核心纹样与器型基因、高级展台柔光摄影、真实材质微距质感、禁止任何文字/水印/UI框，80-130字）"\n` +
    `    },\n` +
    `    { "id": "p2", "name": "...", "category": "伴手礼人气款（如：立体鎏金冰箱贴/书签）", "material": "...", "hook": "...", "imagePrompt": "..." },\n` +
    `    { "id": "p3", "name": "...", "category": "轻奢穿戴/配饰（如：掐丝珐琅胸针/耳饰/丝巾）", "material": "...", "hook": "...", "imagePrompt": "..." },\n` +
    `    { "id": "p4", "name": "...", "category": "雅致桌面/香器（如：琉璃香插/镇纸/氛围灯）", "material": "...", "hook": "...", "imagePrompt": "..." }\n` +
    `  ]\n` +
    `}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(timeoutSec || 105, 105) * 1000);
  try {
    const resp = await fetch(chatUrl, {
      method: 'POST',
      redirect: 'error',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${activeKey}` },
      body: JSON.stringify({
        model: visionModel,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: promptText },
              { type: 'image_url', image_url: { url: dataUri } },
            ],
          },
        ],
        temperature: 0.5,
      }),
      signal: controller.signal,
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data?.error?.message || `文物基因解析接口返回 HTTP ${resp.status}`);
    const raw = String(data?.choices?.[0]?.message?.content || '').trim();
    const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error('模型未返回有效的文物基因 JSON');
    return { dna: JSON.parse(jsonMatch[0]), modelUsed: visionModel };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Cultural Narrative & Museum Curator Pitch / Factory Proofing Spec Generator.
 */
export async function executeLiveCulturalNarrative({
  resolved,
  imageBuffer = null,
  mimeType = 'image/jpeg',
  mode = 'pitch',
  taskTitle = '',
  museum = '',
  artifactName = '',
  dynasty = '',
  materials = '',
  selectedCardTitles = [],
  customDimensions = '',
}) {
  if (!resolved?.activeKey) return null;
  const { endpoint, activeKey, modelVersion, timeoutSec } = resolved;
  const chatUrl = await assertSafeOutboundUrlResolved(resolveCompatibleRoute(endpoint, '/chat/completions'));
  const visionModel = (await pickLiveChatModelCandidates({ resolved, requireVision: true }))[0];

  const dimSpecNote = customDimensions
    ? `，【设计师指定精准成品/打样尺寸：${customDimensions}，请严格按此长宽高规格推导壁厚、公差、内托余量与礼盒刀模尺寸！】`
    : '';

  const promptText =
    mode === 'proofing'
      ? `你是资深博物馆文创打样工艺师。请针对当前定稿方案（项目：${taskTitle}，文物：${dynasty} ${artifactName}，材质：${materials}，关联图稿：${selectedCardTitles.join('、')}${dimSpecNote}）` +
        `输出可直接交付工厂核对的打样工艺说明（严格扁平 JSON，除 qcChecklist 为字符串数组外，其余每个字段值都必须是简明单段文本，严禁嵌套对象或 Markdown；尺寸/公差/色号请使用标准阿拉伯数字与符号，如 180mm、±0.5mm、Pantone 476C，不要把数字写成汉字）：\n` +
        `{"title":"打样工艺单标题","dimensions":"成品精准尺寸与公差（若已指定长宽高须原样标明，未指定时标注为建议参考值且须工程实测复核）","materialSpec":"主材质与配件工艺标准","surfaceCraft":"表面釉色/电镀/描金/印刷工艺与公差控制要点","colorStandard":"Pantone/传统色号核色要求（如 Pantone 476C）","packagingSpec":"内托/礼盒/刀模尺寸与防摔打样要求","qcChecklist":["首样验收核查点1","核查点2","核查点3","核查点4"]}`
      : `你是中国顶级博物馆文创策划总监。请结合图片与文物背景（项目：${taskTitle}，馆藏：${museum} · ${dynasty} ${artifactName}，材质：${materials}，入选展示图：${selectedCardTitles.join('、')}）` +
        `写一份能让博物馆馆长与消费市场双双心动的文化叙事提案（严格扁平 JSON，严禁嵌套对象或 Markdown）：\n` +
        `{"seriesNames":["雅致国风命名1（附4字副标）","命名2","命名3"],"culturalOrigin":"文物历史出处与文化典故背书（80-130字，严谨雅致）","designTranslation":"造型与纹样的当代转译逻辑（60-100字）","sellingPoints":["核心卖点1","卖点2","卖点3"],"socialCopy":"一段可直接发小红书/公众号的高审美种草文案（80-120字，带3个话题标签）"}`;

  const asPlainText = (val) => {
    if (val === null || val === undefined) return '';
    if (typeof val === 'string') return val.trim();
    if (typeof val === 'number' || typeof val === 'boolean') return String(val);
    if (Array.isArray(val)) return val.map(asPlainText).filter(Boolean).join('；');
    if (typeof val === 'object') {
      return Object.entries(val)
        .map(([k, v]) => `${k}: ${asPlainText(v)}`)
        .filter(Boolean)
        .join('，');
    }
    return '';
  };

  const normalizePayload = (rawObj) => {
    if (mode === 'proofing') {
      const checklistRaw = Array.isArray(rawObj?.qcChecklist) ? rawObj.qcChecklist : [];
      return {
        title: asPlainText(rawObj?.title) || `${artifactName || taskTitle || '文创产品'} · 打样工艺说明单`,
        dimensions: asPlainText(rawObj?.dimensions) || '按立项尺寸规范执行（需工艺师实测复核）',
        materialSpec: asPlainText(rawObj?.materialSpec) || materials || '按馆藏主材质工艺要求',
        surfaceCraft: asPlainText(rawObj?.surfaceCraft) || '表面釉色/金属电镀均匀细腻，纹样清晰无毛刺',
        colorStandard: asPlainText(rawObj?.colorStandard) || '参照文物标准色卡打色核样',
        packagingSpec: asPlainText(rawObj?.packagingSpec) || '特种纸天地盖礼盒配定型防震内托，预留 3mm 出血',
        qcChecklist: checklistRaw.map(asPlainText).filter(Boolean).slice(0, 6),
      };
    }
    return {
      seriesNames: (Array.isArray(rawObj?.seriesNames) ? rawObj.seriesNames : [])
        .map(asPlainText)
        .filter(Boolean)
        .slice(0, 5),
      culturalOrigin: asPlainText(rawObj?.culturalOrigin),
      designTranslation: asPlainText(rawObj?.designTranslation),
      sellingPoints: (Array.isArray(rawObj?.sellingPoints) ? rawObj.sellingPoints : [])
        .map(asPlainText)
        .filter(Boolean)
        .slice(0, 5),
      socialCopy: asPlainText(rawObj?.socialCopy),
    };
  };

  const runCall = async (useImage, useLowEffort, timeoutMs) => {
    const content =
      useImage && imageBuffer
        ? [
            { type: 'text', text: promptText },
            { type: 'image_url', image_url: { url: `data:${mimeType};base64,${imageBuffer.toString('base64')}` } },
          ]
        : promptText;
    const bodyObj = {
      model: visionModel,
      messages: [{ role: 'user', content }],
      temperature: 0.55,
      max_tokens: 1800,
    };
    if (useLowEffort) bodyObj.reasoning_effort = 'low';

    const ctrl = new AbortController();
    const tm = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const resp = await fetch(chatUrl, {
        method: 'POST',
        redirect: 'error',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${activeKey}` },
        body: JSON.stringify(bodyObj),
        signal: ctrl.signal,
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        const err = new Error(data?.error?.message || `文化叙事生成返回 HTTP ${resp.status}`);
        err.status = resp.status;
        throw err;
      }
      const raw = String(data?.choices?.[0]?.message?.content || '').trim();
      const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
      const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
      if (!jsonMatch) throw new Error('模型未返回有效 JSON 内容');
      return { payload: normalizePayload(JSON.parse(jsonMatch[0])), modelUsed: visionModel };
    } finally {
      clearTimeout(tm);
    }
  };

  const baseTimeoutMs = Math.max(timeoutSec || 115, 115) * 1000;
  try {
    return await runCall(Boolean(imageBuffer), true, baseTimeoutMs);
  } catch (firstErr) {
    if (firstErr?.status === 400) {
      return await runCall(Boolean(imageBuffer), false, baseTimeoutMs);
    }
    if (imageBuffer) {
      return await runCall(false, true, 90000);
    }
    throw firstErr;
  }
}

/**
 * Real text-to-image / img2img call for OpenAI / Ark (即梦/豆包) / Liblib / Roco-AI.
 * Returns { imageUrl } persisted in /uploads/, or null if no API key configured.
 */
export async function executeLiveImageGeneration({
  resolved,
  prompt,
  aspectRatio = '1:1',
  negativePrompt = '',
  referenceBuffer = null,
  styleRefBuffer = null,
  extraRefBuffers = [],
  publicSourceImageUrl = '',
  strictReference = false,
  seed = null,
}) {
  if (!resolved?.activeKey) return null;
  const { model, endpoint, activeKey, activeSecret, modelVersion, workflowDeepenId, timeoutSec } = resolved;
  await assertSafeOutboundUrlResolved(endpoint);
  const isVolcArk =
    model.apiConfig?.protocol === 'volcengine' ||
    /volces\.com|ark\.cn-/i.test(endpoint) ||
    /seedream/i.test(String(modelVersion || ''));
  const sizeMap = isVolcArk
    ? { '1:1': '2048x2048', '4:3': '2304x1728', '3:4': '1728x2304', '16:9': '2560x1440' }
    : { '1:1': '1024x1024', '4:3': '1152x896', '3:4': '896x1152', '16:9': '1344x768' };
  const size = sizeMap[aspectRatio] || (isVolcArk ? '2048x2048' : '1024x1024');
  const parsedSeed =
    seed !== null && seed !== undefined && String(seed).trim() !== '' && Number.isFinite(Number(seed))
      ? Math.max(0, Math.floor(Number(seed)))
      : null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(timeoutSec || 180, 180) * 1000);
  try {
    if (isOfficialLiblibEngine(model.id, model.protocol || model.apiConfig?.protocol, endpoint)) {
      const libRes = await executeLiblibImageCall({
        endpoint,
        activeKey,
        activeSecret,
        workflowId: workflowDeepenId,
        prompt,
        aspectRatio,
        publicSourceImageUrl,
        isLineart: false,
        strictReference,
        prefix: 'liblib',
        signal: controller.signal,
      });
      return {
        ...libRes,
        seed: parsedSeed,
        seedSupported: true,
      };
    }

    const pickImageModelCandidates = async () => {
      const explicitImg =
        modelVersion && /image|dall|flux|seedream|wanx|sd|kolors|cogview/i.test(modelVersion)
          ? modelVersion
          : '';
      const liveIds = await fetchProviderLiveModels({
        modelId: model.id,
        endpoint,
        apiKey: activeKey,
        protocol: model.apiConfig?.protocol,
      }).catch(() => []);

      const preferredOrder = [
        'gpt-image-2.6-sunburst',
        'gpt-image-2.6',
        'gpt-image-2.6-flare',
        'gpt-image-2.5-sunburst',
        'gpt-image-2.5-flare',
        'gpt-image-2',
        'gpt-image-1.5',
        'gpt-image-1',
        'dall-e-3',
      ];
      const liveImgIds = liveIds.filter((id) =>
        /image|dall|flux|seedream|wanx|kolors|cogview/i.test(id)
      );
      const rankedLive = [
        ...preferredOrder.filter((p) => liveImgIds.includes(p)),
        ...liveImgIds.filter((id) => !preferredOrder.includes(id)),
      ];

      const list = [];
      if (explicitImg) list.push(explicitImg);
      for (const id of rankedLive) {
        if (!list.includes(id)) list.push(id);
      }
      if (list.length === 0) {
        if (model.id === 'chatgpt') {
          list.push('gpt-image-2.6-sunburst', 'gpt-image-2.6', 'gpt-image-2.6-flare', 'gpt-image-1');
        } else {
          list.push(modelVersion || 'doubao-seedream-4-5');
        }
      }
      return list.slice(0, 4);
    };

    const imgCandidates = await pickImageModelCandidates();
    const chosenImgModel = imgCandidates[0];
    const isGptImage = /^gpt-image/i.test(chosenImgModel);
    const isChannelOrModelMiss = (resp, data) => {
      const msg = String(data?.error?.message || data?.message || '');
      return (
        resp?.status === 503 ||
        resp?.status === 404 ||
        /no available channel|model.*not.*found|does not exist|unsupported model/i.test(msg)
      );
    };
    const fullPrompt = negativePrompt
      ? `${String(prompt || '').slice(0, 3500)}（严禁出现：${String(negativePrompt).slice(0, 500)}）`
      : String(prompt || '').slice(0, 4000);

    const detectBufMime = (buf) => {
      if (buf && buf.length >= 4) {
        if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return { mime: 'image/png', ext: 'png' };
        if (buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46) return { mime: 'image/webp', ext: 'webp' };
      }
      return { mime: 'image/jpeg', ext: 'jpg' };
    };

    // REAL PIXEL-CONDITIONED IMAGE-TO-IMAGE via /images/edits when referenceBuffer is present!
    // Supports 1 to 6 reference product images simultaneously via `image[]` for multi-product poster synthesis!
    let lastEditErrMsg = '';
    if (referenceBuffer && (model.id === 'chatgpt' || model.apiConfig?.protocol === 'openai_compat' || isGptImage)) {
      const editUrl = await assertSafeOutboundUrlResolved(
        resolveCompatibleRoute(endpoint, '/images/edits')
      );
      const allRefBuffers = [
        referenceBuffer,
        ...(styleRefBuffer ? [styleRefBuffer] : []),
        ...(Array.isArray(extraRefBuffers) ? extraRefBuffers.filter((b) => b && Buffer.isBuffer(b)) : []),
      ].slice(0, 6);
      const allRefMetas = allRefBuffers.map((buf) => detectBufMime(buf));
      const isTransientEditErr = (resp, data) => {
        const st = resp?.status || 0;
        const msg = String(data?.error?.message || data?.message || '');
        return (
          st === 408 ||
          st === 500 ||
          st === 502 ||
          st === 503 ||
          st === 504 ||
          /timeout|timed out|overloaded|bad gateway|gateway|temporarily|network|aborted|upstream/i.test(msg)
        );
      };
      const sendConditionedEdit = async (useModel, attachAllRefs, withHighQuality = true) => {
        const form = new FormData();
        form.append('model', useModel);
        form.append('prompt', fullPrompt);
        if (withHighQuality && /^gpt-image/i.test(useModel)) {
          form.append('quality', 'high');
        }
        if (attachAllRefs && allRefBuffers.length > 1) {
          allRefBuffers.forEach((buf, idx) => {
            const m = allRefMetas[idx];
            form.append('image[]', new Blob([buf], { type: m.mime }), `product_ref_${idx + 1}.${m.ext}`);
          });
        } else {
          const m = allRefMetas[0];
          form.append('image', new Blob([allRefBuffers[0]], { type: m.mime }), `master_ref.${m.ext}`);
        }
        const perAttemptCtrl = new AbortController();
        const perTimer = setTimeout(() => perAttemptCtrl.abort(), 95 * 1000);
        const onParentAbort = () => perAttemptCtrl.abort();
        controller.signal.addEventListener('abort', onParentAbort, { once: true });
        try {
          const resp = await fetch(editUrl, {
            method: 'POST',
            redirect: 'error',
            headers: { Authorization: `Bearer ${activeKey}` },
            body: form,
            signal: perAttemptCtrl.signal,
          });
          const data = await resp.json().catch(() => ({}));
          return { resp, data };
        } finally {
          clearTimeout(perTimer);
          controller.signal.removeEventListener('abort', onParentAbort);
        }
      };

      const tryExtractSaved = async (data, usedModel) => {
        const item = data?.data?.[0];
        if (item?.b64_json) {
          const saved = saveDataUrlToUploads(`data:image/png;base64,${item.b64_json}`, model.id);
          if (saved) {
            return {
              imageUrl: saved,
              referenceConditioned: true,
              modelUsed: usedModel,
              seed: parsedSeed,
              seedSupported: !/^gpt-image/i.test(usedModel),
            };
          }
        }
        if (item?.url) {
          return {
            imageUrl: await downloadRemoteImageToUploads(item.url, model.id),
            referenceConditioned: true,
            modelUsed: usedModel,
            seed: parsedSeed,
            seedSupported: !/^gpt-image/i.test(usedModel),
          };
        }
        return null;
      };

      for (const candModel of imgCandidates) {
        if (controller.signal.aborted) break;
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            let { resp, data } = await sendConditionedEdit(candModel, allRefBuffers.length > 1, true);
            if (isRateLimitError(resp, data)) {
              throw new Error('上游接口触发每分钟请求上限（429 频控），请稍等 20~30 秒后重试');
            }
            if (!resp.ok && /^gpt-image/i.test(candModel) && /quality|invalid.*param|unknown/i.test(String(data?.error?.message || ''))) {
              ({ resp, data } = await sendConditionedEdit(candModel, allRefBuffers.length > 1, false));
            }
            if (
              !resp.ok &&
              allRefBuffers.length === 2 &&
              !isChannelOrModelMiss(resp, data) &&
              !isTransientEditErr(resp, data)
            ) {
              ({ resp, data } = await sendConditionedEdit(candModel, false, false));
              if (isRateLimitError(resp, data)) {
                throw new Error('上游接口触发每分钟请求上限（429 频控），请稍等 20~30 秒后重试');
              }
            }
            if (resp.ok) {
              const extracted = await tryExtractSaved(data, candModel);
              if (extracted) return extracted;
              lastEditErrMsg = `${candModel} 返回空图像数据`;
            } else {
              lastEditErrMsg = data?.error?.message || data?.message || `${candModel} HTTP ${resp.status}`;
            }
            if (isChannelOrModelMiss(resp, data)) {
              // Move immediately to the next available image model on the relay
              break;
            }
            if (isTransientEditErr(resp, data) && attempt === 0) {
              // Brief backoff before retrying same model on transient 5xx/timeout
              await new Promise((r) => setTimeout(r, 1500));
              continue;
            }
            break;
          } catch (editErr) {
            const msg = String(editErr?.message || '图生图请求中断');
            if (/429|频控|request limit|rate limit/i.test(msg)) {
              throw editErr;
            }
            lastEditErrMsg = msg;
            if (attempt === 0 && !controller.signal.aborted) {
              await new Promise((r) => setTimeout(r, 1200));
              continue;
            }
            break;
          }
        }
      }

      // CRITICAL: For strict reference-locked tasks (三视图 / 线稿 / 爆炸图 / 展陈 / 材质试穿 / 礼盒 / 融合),
      // NEVER silently fall back to blind text-to-image /images/generations (which would hallucinate an unrelated object!).
      if (strictReference) {
        throw new Error(
          `图生图参考锁图通道暂时异常（${lastEditErrMsg || '上游响应超时'}）。为避免生成与原图无关的画面，已中止并拒绝退回无参考纯文生图，请点击「重试」`
        );
      }
    }

    // Standard text-to-image fallback (/images/generations)
    const imageUrlEndpoint = await assertSafeOutboundUrlResolved(
      resolveCompatibleRoute(endpoint, '/images/generations')
    );

    const callGen = async (imgModel) => {
      const gptImg = /^gpt-image/i.test(imgModel);
      const payload = {
        model: imgModel,
        prompt: fullPrompt,
        size: gptImg ? '1024x1024' : size,
        n: 1,
      };
      if (gptImg) {
        payload.quality = 'high';
      } else {
        payload.response_format = 'url';
        if (parsedSeed !== null) payload.seed = parsedSeed;
        if (isVolcArk && (publicSourceImageUrl || referenceBuffer)) {
          payload.image =
            publicSourceImageUrl ||
            `data:${detectBufMime(referenceBuffer).mime};base64,${referenceBuffer.toString('base64')}`;
        }
      }
      const resp = await fetch(imageUrlEndpoint, {
        method: 'POST',
        redirect: 'error',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeKey}`,
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      const data = await resp.json().catch(() => ({}));
      return { resp, data };
    };

    let lastResp = null;
    let lastData = null;
    let lastTriedModel = chosenImgModel;
    for (const candModel of imgCandidates) {
      lastTriedModel = candModel;
      const { resp, data } = await callGen(candModel);
      lastResp = resp;
      lastData = data;
      if (isRateLimitError(resp, data)) {
        throw new Error('上游接口触发每分钟请求上限（429 频控），请稍等 20~30 秒后重试');
      }
      if (resp.ok) break;
      if (!isChannelOrModelMiss(resp, data)) break;
    }
    const resp = lastResp;
    const data = lastData;
    if (!resp?.ok) {
      if (isRateLimitError(resp, data)) {
        throw new Error('上游接口触发每分钟请求上限（429 频控），请稍等 20~30 秒后重试');
      }
      const rawErr = data?.error?.message || data?.message || `生图接口返回 HTTP ${resp?.status || 500}`;
      if (/no available channel/i.test(rawErr)) {
        const pickedLabel = modelVersion && modelVersion !== lastTriedModel ? `（你当前选中的「${modelVersion}」为对话模型，系统自动转调生图通道「${imgCandidates.join(' / ')}」）` : '';
        throw new Error(
          `中转站当前暂无可用生图通道${pickedLabel}。请在「模型中心」更换有生图渠道的中转站或密钥后点「重试」`
        );
      }
      throw new Error(rawErr);
    }
    const item = data?.data?.[0];
    if (item?.b64_json) {
      const saved = saveDataUrlToUploads(`data:image/png;base64,${item.b64_json}`, model.id);
      if (saved) {
        return {
          imageUrl: saved,
          referenceConditioned: false,
          modelUsed: lastTriedModel,
          seed: parsedSeed,
          seedSupported: !/^gpt-image/i.test(lastTriedModel),
        };
      }
    }
    if (item?.url) {
      return {
        imageUrl: await downloadRemoteImageToUploads(item.url, model.id),
        referenceConditioned: false,
        modelUsed: lastTriedModel,
        seed: parsedSeed,
        seedSupported: !/^gpt-image/i.test(lastTriedModel),
      };
    }
    throw new Error('接口未返回图片数据');
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Real masked inpainting call (OpenAI /images/edits or Liblib/Ark/Roco inpaint) when API key is configured.
 */
export async function executeLiveInpaint({
  resolved,
  sourceBuffer,
  maskBuffer,
  publicSourceImageUrl = '',
  prompt,
  keepPrompt,
  isLineart = false,
}) {
  if (!resolved?.activeKey) return null;
  const { model, endpoint, activeKey, activeSecret, modelVersion, workflowLineartId, workflowDeepenId, timeoutSec } = resolved;
  await assertSafeOutboundUrlResolved(endpoint);
  const fullPrompt = keepPrompt
    ? `${String(prompt || '').slice(0, 3000)}；严格保持不变区域：${String(keepPrompt).slice(0, 1000)}`
    : String(prompt || '').slice(0, 4000);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(timeoutSec || 160, 160) * 1000);
  try {
    if (model.id === 'chatgpt' || model.apiConfig?.protocol === 'openai_compat') {
      const editUrl = await assertSafeOutboundUrlResolved(
        resolveCompatibleRoute(endpoint, '/images/edits')
      );
      const detectBufMime = (buf) => {
        if (buf && buf.length >= 4) {
          if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return { mime: 'image/png', ext: 'png' };
          if (buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46) return { mime: 'image/webp', ext: 'webp' };
        }
        return { mime: 'image/jpeg', ext: 'jpg' };
      };
      const srcMeta = detectBufMime(sourceBuffer);
      const liveIds = await fetchProviderLiveModels({
        modelId: model.id,
        endpoint,
        apiKey: activeKey,
        protocol: model.apiConfig?.protocol,
      }).catch(() => []);
      const preferredOrder = [
        'gpt-image-2.6-sunburst',
        'gpt-image-2.6',
        'gpt-image-2.6-flare',
        'gpt-image-2.5-sunburst',
        'gpt-image-2.5-flare',
        'gpt-image-2',
        'gpt-image-1.5',
        'gpt-image-1',
      ];
      const liveImgIds = liveIds.filter((id) => /image|dall/i.test(id));
      const editCandidates = [];
      if (modelVersion && /image|dall/i.test(modelVersion)) editCandidates.push(modelVersion);
      for (const p of preferredOrder) {
        if (liveImgIds.includes(p) && !editCandidates.includes(p)) editCandidates.push(p);
      }
      for (const id of liveImgIds) {
        if (!editCandidates.includes(id)) editCandidates.push(id);
      }
      if (editCandidates.length === 0) {
        editCandidates.push('gpt-image-2.6-sunburst', 'gpt-image-2.6', 'gpt-image-2.6-flare', 'gpt-image-1');
      }

      const sendEdit = async (useModel, withMask, withHighQuality = true) => {
        const form = new FormData();
        form.append('model', useModel);
        form.append('prompt', fullPrompt);
        if (withHighQuality && /^gpt-image/i.test(useModel)) {
          form.append('quality', 'high');
        }
        form.append('image', new Blob([sourceBuffer], { type: srcMeta.mime }), `source.${srcMeta.ext}`);
        if (withMask && maskBuffer) {
          form.append('mask', new Blob([maskBuffer], { type: 'image/png' }), 'mask.png');
        }
        const resp = await fetch(editUrl, {
          method: 'POST',
          redirect: 'error',
          headers: { Authorization: `Bearer ${activeKey}` },
          body: form,
          signal: controller.signal,
        });
        const data = await resp.json().catch(() => ({}));
        return { resp, data };
      };

      let lastResp = null;
      let lastData = null;
      let lastModel = editCandidates[0];
      for (const editModel of editCandidates.slice(0, 4)) {
        lastModel = editModel;
        let { resp, data } = await sendEdit(editModel, Boolean(maskBuffer), true);
        lastResp = resp;
        lastData = data;
        if (isRateLimitError(resp, data)) {
          throw new Error('上游接口触发每分钟请求上限（429 频控），请稍等 20~30 秒后重试');
        }
        if (!resp.ok && /^gpt-image/i.test(editModel) && /quality|invalid.*param|unknown/i.test(String(data?.error?.message || ''))) {
          ({ resp, data } = await sendEdit(editModel, Boolean(maskBuffer), false));
          lastResp = resp;
          lastData = data;
        }
        const missMsg = String(data?.error?.message || '');
        const isMiss = resp.status === 503 || resp.status === 404 || /no available channel|model.*not.*found|does not exist|unsupported model/i.test(missMsg);
        if (!resp.ok && maskBuffer && !isMiss) {
          ({ resp, data } = await sendEdit(editModel, false, false));
          lastResp = resp;
          lastData = data;
          if (isRateLimitError(resp, data)) {
            throw new Error('上游接口触发每分钟请求上限（429 频控），请稍等 20~30 秒后重试');
          }
        }
        if (resp.ok) break;
        if (!isMiss) break;
      }
      const resp = lastResp;
      const data = lastData;
      if (!resp?.ok) {
        throw new Error(
          isRateLimitError(resp, data)
            ? '上游接口触发每分钟请求上限（429 频控），请稍等 20~30 秒后重试'
            : data?.error?.message || `重绘接口返回 HTTP ${resp?.status || 500}`
        );
      }
      const item = data?.data?.[0];
      if (item?.b64_json) {
        return { imageUrl: saveDataUrlToUploads(`data:image/png;base64,${item.b64_json}`, 'inpaint'), modelUsed: lastModel };
      }
      if (item?.url) {
        return { imageUrl: await downloadRemoteImageToUploads(item.url, 'inpaint'), modelUsed: lastModel };
      }
      throw new Error('重绘接口未返回结果图');
    }

    if (isOfficialLiblibEngine(model.id, model.protocol || model.apiConfig?.protocol, endpoint)) {
      return await executeLiblibImageCall({
        endpoint,
        activeKey,
        activeSecret,
        workflowId: isLineart ? workflowLineartId : workflowDeepenId,
        prompt: fullPrompt,
        aspectRatio: '1:1',
        publicSourceImageUrl,
        isLineart,
        strictReference: true,
        prefix: isLineart ? 'lineart' : 'inpaint',
        signal: controller.signal,
      });
    }

    return executeLiveImageGeneration({
      resolved,
      prompt: fullPrompt,
      referenceBuffer: sourceBuffer,
      publicSourceImageUrl,
      strictReference: true,
    });
  } finally {
    clearTimeout(timer);
  }
}
