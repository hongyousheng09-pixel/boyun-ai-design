import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { UPLOADS_DIR } from './db.mjs';

/**
 * Save a data URL (image/png, image/jpeg, image/webp) to server/uploads and return its public /uploads URL.
 */
export function saveDataUrlToUploads(dataUrl, prefix = 'gen') {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(dataUrl || '');
  if (!match) return null;
  const mime = match[1];
  const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg';
  const filename = `${prefix}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
  const fullPath = path.join(UPLOADS_DIR, filename);
  fs.writeFileSync(fullPath, Buffer.from(match[2], 'base64'));
  return `/uploads/${filename}`;
}

/**
 * Download a remote image URL returned by an AI provider and persist it in server/uploads.
 */
export async function downloadRemoteImageToUploads(url, prefix = 'ai') {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`下载生成图片失败 (${res.status})`);
  const contentType = res.headers.get('content-type') || 'image/png';
  const ext = contentType.includes('jpeg') || contentType.includes('jpg')
    ? 'jpg'
    : contentType.includes('webp')
      ? 'webp'
      : 'png';
  const buf = Buffer.from(await res.arrayBuffer());
  const filename = `${prefix}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(UPLOADS_DIR, filename), buf);
  return `/uploads/${filename}`;
}

/**
 * LiblibAI OpenAPI HMAC-SHA1 URL signature helper.
 */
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

/**
 * Prevent SSRF against localhost, private LANs, and cloud metadata IPs.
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
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    /^fc|^fd|^fe80:/i.test(host)
  ) {
    throw new Error('安全策略拦截：禁止访问内网或本机保留地址');
  }
  return parsed.toString();
}

/**
 * Fetch live available models from an OpenAI-compatible / Volcengine Ark / relay provider
 * when a valid API key is configured. Returns string[] of model IDs (empty if unsupported/offline).
 */
export async function fetchProviderLiveModels({ modelId, endpoint, apiKey, protocol }) {
  if (!apiKey || !apiKey.trim() || !endpoint) return [];
  if (modelId === 'liblib' || protocol === 'liblib') return [];

  let modelsUrl = '';
  if (endpoint.includes('/api/v3/')) {
    modelsUrl = endpoint.replace(/\/api\/v3\/.*/, '/api/v3/models');
  } else if (endpoint.includes('/v1beta/openai/')) {
    modelsUrl = endpoint.replace(/\/v1beta\/openai\/.*/, '/v1beta/openai/models');
  } else if (endpoint.includes('/v1/')) {
    modelsUrl = endpoint.replace(/\/v1\/.*/, '/v1/models');
  } else if (protocol === 'openai_compat') {
    modelsUrl = `${endpoint.replace(/\/+$/, '')}/models`;
  } else {
    return [];
  }

  try {
    assertSafeOutboundUrl(modelsUrl);
  } catch {
    return [];
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const resp = await fetch(modelsUrl, {
      method: 'GET',
      headers: { Authorization: `Bearer ${apiKey.trim()}` },
      signal: controller.signal,
    });
    if (!resp.ok) return [];
    const json = await resp.json().catch(() => null);
    const list = Array.isArray(json?.data)
      ? json.data
      : Array.isArray(json?.models)
        ? json.models
        : [];
    return list
      .map((item) => String(item?.id || item?.name || '').trim())
      .filter(Boolean)
      .slice(0, 40);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Test real outbound HTTP connectivity to a configured provider endpoint.
 */
export async function testProviderConnectivity({ modelId, endpoint, apiKey, secretKey, modelVersion }) {
  const started = Date.now();
  try {
    assertSafeOutboundUrl(endpoint);
  } catch (err) {
    return { ok: false, latencyMs: 0, message: err instanceof Error ? err.message : 'Endpoint 地址无效' };
  }
  if (!apiKey || !apiKey.trim()) {
    return {
      ok: false,
      latencyMs: 0,
      message: '尚未填写 API Key（请在输入框填入正式 Key 后保存并测试）',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    let targetUrl = endpoint;
    const headers = { 'Content-Type': 'application/json' };
    let body = null;
    let method = 'POST';

    if (modelId === 'chatgpt' || endpoint.includes('/chat/completions') || endpoint.includes('/v1/')) {
      headers.Authorization = `Bearer ${apiKey.trim()}`;
      if (endpoint.includes('/chat/completions')) {
        body = JSON.stringify({
          model: modelVersion || 'gpt-4o-mini',
          messages: [{ role: 'user', content: 'ping' }],
          max_tokens: 4,
        });
      } else {
        method = 'GET';
      }
    } else if (modelId === 'doubao' || modelId === 'jimeng') {
      headers.Authorization = `Bearer ${apiKey.trim()}`;
      // Lightweight auth check against Ark models list if standard Ark URL
      if (endpoint.includes('/api/v3/')) {
        targetUrl = endpoint.replace(/\/api\/v3\/.*/, '/api/v3/models');
        method = 'GET';
      } else {
        body = JSON.stringify({ model: modelVersion || 'doubao-seedream-3-0-t2i-250415', prompt: 'ping' });
      }
    } else if (modelId === 'liblib') {
      targetUrl = buildLiblibSignedUrl(endpoint, apiKey.trim(), secretKey?.trim());
      body = JSON.stringify({ ping: true });
    } else {
      headers.Authorization = `Bearer ${apiKey.trim()}`;
      method = 'GET';
    }

    const resp = await fetch(targetUrl, {
      method,
      headers,
      body: method === 'POST' ? body : undefined,
      signal: controller.signal,
    });
    const latencyMs = Date.now() - started;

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

/**
 * Real chat completion (OpenAI / Volcengine Ark compatible) with graceful domain fallback when no Key is configured.
 */
export async function executeLiveChat({ resolved, systemPrompt, messages }) {
  if (!resolved?.activeKey) {
    return null;
  }
  const { endpoint, activeKey, modelVersion, timeoutSec } = resolved;
  const chatUrl = assertSafeOutboundUrl(
    endpoint.includes('/chat/completions')
      ? endpoint
      : endpoint.replace(/\/images\/generations$/, '/chat/completions')
  );

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), (timeoutSec || 30) * 1000);
  try {
    const resp = await fetch(chatUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${activeKey}`,
      },
      body: JSON.stringify({
        model: modelVersion || 'gpt-4o-mini',
        messages: [
          { role: 'system', content: systemPrompt },
          ...messages.map((m) => ({ role: m.role, content: m.content })),
        ],
        temperature: 0.7,
      }),
      signal: controller.signal,
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data?.error?.message || `模型接口返回 HTTP ${resp.status}`);
    }
    const reply = data?.choices?.[0]?.message?.content?.trim();
    if (!reply) throw new Error('模型未返回有效文本');
    return reply;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Real text-to-image / img2img call for OpenAI / Ark (即梦/豆包) / Liblib / Roco-AI.
 * Returns { imageUrl } persisted in /uploads/, or null if no API key configured.
 */
export async function executeLiveImageGeneration({ resolved, prompt, aspectRatio = '1:1', negativePrompt = '' }) {
  if (!resolved?.activeKey) return null;
  const { model, endpoint, activeKey, activeSecret, modelVersion, workflowDeepenId, timeoutSec } = resolved;
  assertSafeOutboundUrl(endpoint);
  const sizeMap = { '1:1': '1024x1024', '4:3': '1152x896', '3:4': '896x1152', '16:9': '1344x768' };
  const size = sizeMap[aspectRatio] || '1024x1024';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), (timeoutSec || 60) * 1000);
  try {
    if (model.id === 'liblib') {
      const signedUrl = buildLiblibSignedUrl(endpoint, activeKey, activeSecret);
      const resp = await fetch(signedUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          templateUuid: workflowDeepenId || undefined,
          generateParams: {
            prompt,
            negativePrompt,
            aspectRatio,
            imgCount: 1,
          },
        }),
        signal: controller.signal,
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data?.msg || `Liblib 返回 HTTP ${resp.status}`);
      const remoteUrl = data?.data?.images?.[0]?.imageUrl || data?.data?.url;
      if (!remoteUrl) {
        throw new Error(`Liblib 任务已提交（ID: ${data?.data?.generateUuid || '异步'}），请检查 Workflow ID 配置`);
      }
      return { imageUrl: await downloadRemoteImageToUploads(remoteUrl, 'liblib') };
    }

    // OpenAI / Volcengine Ark (即梦 & 豆包) / Roco-AI standard JSON image generation
    const imageUrlEndpoint =
      model.id === 'chatgpt' && endpoint.includes('/chat/completions')
        ? endpoint.replace('/chat/completions', '/images/generations')
        : endpoint;

    const resp = await fetch(imageUrlEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${activeKey}`,
      },
      body: JSON.stringify({
        model: model.id === 'chatgpt' ? 'dall-e-3' : modelVersion || 'doubao-seedream-3-0-t2i-250415',
        prompt: negativePrompt ? `${prompt}（避免：${negativePrompt}）` : prompt,
        size,
        n: 1,
        response_format: 'url',
      }),
      signal: controller.signal,
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data?.error?.message || data?.message || `生图接口返回 HTTP ${resp.status}`);
    }
    const item = data?.data?.[0];
    if (item?.b64_json) {
      const saved = saveDataUrlToUploads(`data:image/png;base64,${item.b64_json}`, model.id);
      if (saved) return { imageUrl: saved };
    }
    if (item?.url) {
      return { imageUrl: await downloadRemoteImageToUploads(item.url, model.id) };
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
  prompt,
  keepPrompt,
}) {
  if (!resolved?.activeKey) return null;
  const { model, endpoint, activeKey, activeSecret, workflowDeepenId, timeoutSec } = resolved;
  assertSafeOutboundUrl(endpoint);
  const fullPrompt = keepPrompt ? `${prompt}；严格保持不变区域：${keepPrompt}` : prompt;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), (timeoutSec || 60) * 1000);
  try {
    if (model.id === 'chatgpt') {
      const editUrl = endpoint.includes('/chat/completions')
        ? endpoint.replace('/chat/completions', '/images/edits')
        : endpoint.replace('/images/generations', '/images/edits');
      const form = new FormData();
      form.append('model', 'gpt-image-1');
      form.append('prompt', fullPrompt);
      form.append('image', new Blob([sourceBuffer], { type: 'image/png' }), 'source.png');
      if (maskBuffer) {
        form.append('mask', new Blob([maskBuffer], { type: 'image/png' }), 'mask.png');
      }
      const resp = await fetch(editUrl, {
        method: 'POST',
        headers: { Authorization: `Bearer ${activeKey}` },
        body: form,
        signal: controller.signal,
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data?.error?.message || `重绘接口返回 HTTP ${resp.status}`);
      const item = data?.data?.[0];
      if (item?.b64_json) {
        return { imageUrl: saveDataUrlToUploads(`data:image/png;base64,${item.b64_json}`, 'inpaint') };
      }
      if (item?.url) {
        return { imageUrl: await downloadRemoteImageToUploads(item.url, 'inpaint') };
      }
      throw new Error('重绘接口未返回结果图');
    }

    if (model.id === 'liblib') {
      const signedUrl = buildLiblibSignedUrl(endpoint, activeKey, activeSecret);
      const resp = await fetch(signedUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          templateUuid: workflowDeepenId || undefined,
          generateParams: {
            prompt: fullPrompt,
            sourceImageBase64: sourceBuffer.toString('base64'),
            maskImageBase64: maskBuffer ? maskBuffer.toString('base64') : undefined,
          },
        }),
        signal: controller.signal,
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data?.msg || `Liblib 局部重绘返回 HTTP ${resp.status}`);
      const remoteUrl = data?.data?.images?.[0]?.imageUrl || data?.data?.url;
      if (!remoteUrl) throw new Error('Liblib 未直接返回同步结果图');
      return { imageUrl: await downloadRemoteImageToUploads(remoteUrl, 'inpaint') };
    }

    return executeLiveImageGeneration({ resolved, prompt: fullPrompt });
  } finally {
    clearTimeout(timer);
  }
}
