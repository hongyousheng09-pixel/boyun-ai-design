import React from 'react';
import { Sparkles } from 'lucide-react';

interface ModelBrandIconProps {
  providerId: string;
  label?: string;
  size?: number;
  className?: string;
}

function resolveBrandLogoSrc(providerId: string, label = ''): string | null {
  const key = `${providerId} ${label}`.toLowerCase();
  if (key.includes('liblib')) return '/assets/brands/liblib.png';
  if (key.includes('jimeng') || key.includes('即梦')) return '/assets/brands/jimeng.png';
  if (key.includes('doubao') || key.includes('豆包')) return '/assets/brands/doubao.png';
  if (key.includes('chatgpt') || key.includes('gpt') || key.includes('openai'))
    return '/assets/brands/chatgpt.png';
  if (key.includes('roco')) return '/assets/brands/roco.png';
  if (key.includes('deepseek')) return '/assets/brands/deepseek.png';
  if (key.includes('gemini') || key.includes('banana')) return '/assets/brands/gemini.png';
  if (key.includes('claude') || key.includes('anthropic')) return '/assets/brands/claude.png';
  if (key.includes('wanxiang') || key.includes('通义') || key.includes('qwen'))
    return '/assets/brands/wanxiang.png';
  if (key.includes('kling') || key.includes('可灵')) return '/assets/brands/kling.png';
  if (key.includes('flux')) return '/assets/brands/flux.png';
  if (key.includes('comfy')) return '/assets/brands/comfyui.png';
  if (key.includes('seedream')) return '/assets/brands/jimeng.png';
  return null;
}

/**
 * Renders the genuine official brand icon image stored in /public/assets/brands/.
 */
export const ModelBrandIcon: React.FC<ModelBrandIconProps> = ({
  providerId,
  label = '',
  size = 18,
  className = '',
}) => {
  const src = resolveBrandLogoSrc(providerId, label);
  if (!src) {
    return (
      <Sparkles
        style={{ width: size, height: size }}
        className={`text-[#135B56] shrink-0 ${className}`}
      />
    );
  }
  return (
    <img
      src={src}
      alt={label || providerId}
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className={`rounded-[5px] object-contain shrink-0 select-none ${className}`}
      draggable={false}
    />
  );
};
