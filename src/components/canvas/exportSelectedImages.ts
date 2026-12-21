import { buildZipBlob, fetchImageAsBytes, triggerBlobDownload, type ZipEntryInput } from '../../utils/zipBuilder';
import type { CanvasNode } from './types';

type ExportMode = 'zip' | 'individual';
const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10];

function filenamePart(value: string) {
  return Array.from(value.trim().replace(/[\\/:*?"<>|\s\p{Cc}]+/gu, '_')).slice(0, 20).join('');
}

async function readPng(node: CanvasNode): Promise<Uint8Array> {
  const url = node.imageUrl || node.svgUrl || '';
  // The production CSP allows local data/blob URLs as images, but not as fetch destinations.
  let objectUrl: string | undefined;
  if (!/^(data:|blob:)/i.test(url)) {
    const bytes = await fetchImageAsBytes(url);
    if (!bytes?.length) throw new Error('图片读取失败');
    if (pngSignature.every((value, i) => bytes[i] === value)) return bytes;
    const isSvg = url === node.svgUrl || /\.svg(?:[?#]|$)/i.test(url) ||
      /<svg[\s>]/i.test(new TextDecoder().decode(bytes.subarray(0, 512)));
    objectUrl = URL.createObjectURL(new Blob([bytes.slice().buffer], { type: isSvg ? 'image/svg+xml' : '' }));
  }
  try {
    const image = new Image();
    image.src = objectUrl || url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('无法转换为 PNG');
    ctx.drawImage(image, 0, 0);
    const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!png) throw new Error('无法转换为 PNG');
    return new Uint8Array(await png.arrayBuffer());
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

export async function exportSelectedImages(nodes: CanvasNode[], project: string, mode: ExportMode) {
  const date = new Date().toLocaleDateString('sv-SE');
  const entries: ZipEntryInput[] = [];
  const manifest = ['# 画布图片导出清单', '', `项目：${project}`, `日期：${date}`, `选中：${nodes.length} 张`];
  const skipped: string[] = [];
  let exported = 0;
  for (const [index, node] of nodes.entries()) {
    const number = String(index + 1).padStart(2, '0');
    const title = node.title?.trim() || '未命名';
    const author = node.authorName?.trim() || '未知';
    const badge = node.badge?.trim() || '无角标';
    const name = [number, author, title, badge].map(filenamePart).join('_') + '.png';
    manifest.push('', `## ${number}. ${title}`, '', `- 角标：${badge}`, `- 作者：${author}`,
      `- Seed：${node.seed ?? '未记录'}`, `- 提示词：${node.prompt?.trim() || '未记录'}`);
    try {
      const bytes = await readPng(node);
      if (mode === 'zip') {
        entries.push({ name, data: bytes });
      } else {
        triggerBlobDownload(new Blob([bytes.slice().buffer], { type: 'image/png' }), name);
        // Space out all download requests, including the final manifest.
        await new Promise((resolve) => window.setTimeout(resolve, 250));
      }
      exported++;
      manifest.push(`- 文件：${name}`);
    } catch {
      skipped.push(`${number}「${title}」`);
      manifest.push('- 状态：导出失败，已跳过');
    }
  }
  const content = manifest.join('\n') + '\n';
  if (mode === 'zip') {
    entries.push({ name: '导出清单.md', data: content });
    triggerBlobDownload(buildZipBlob(entries), `${filenamePart(project) || '项目'}_选中${nodes.length}张_${date}.zip`);
  } else {
    triggerBlobDownload(new Blob([content], { type: 'text/markdown;charset=utf-8' }), '导出清单.md');
  }
  return { exported, skipped };
}
