import React from 'react';

interface ModelBrandIconProps {
  providerId: string;
  label?: string;
  size?: number;
  className?: string;
}

/**
 * Crisp, authentic vector brand marks for each AI provider — replaces clunky letter boxes.
 */
export const ModelBrandIcon: React.FC<ModelBrandIconProps> = ({
  providerId,
  label = '',
  size = 18,
  className = '',
}) => {
  const key = `${providerId} ${label}`.toLowerCase();

  // OpenAI / ChatGPT hexagonal interlocking knot
  if (key.includes('chatgpt') || key.includes('gpt') || key.includes('openai')) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`shrink-0 ${className}`}>
        <path
          d="M22.28 9.82a5.98 5.98 0 0 0-.52-4.91 6.05 6.05 0 0 0-6.51-2.9A6.07 6.07 0 0 0 4.98 4.18a5.98 5.98 0 0 0-4 2.9 6.05 6.05 0 0 0 .74 7.1 5.98 5.98 0 0 0 .51 4.91 6.05 6.05 0 0 0 6.51 2.9 5.98 5.98 0 0 0 4.5 2.01 6.06 6.06 0 0 0 5.77-4.21 5.99 5.99 0 0 0 4-2.9 6.06 6.06 0 0 0-.73-7.07Zm-9.02 12.61a4.48 4.48 0 0 1-2.88-1.04l.14-.08 4.78-2.76a.8.8 0 0 0 .39-.68v-6.74l2.02 1.17a.07.07 0 0 1 .04.05v5.58a4.5 4.5 0 0 1-4.49 4.5ZM3.6 18.3a4.47 4.47 0 0 1-.54-3.01l.14.09 4.78 2.76a.77.77 0 0 0 .78 0l5.84-3.37v2.33a.08.08 0 0 1-.03.06l-4.84 2.79a4.5 4.5 0 0 1-6.13-1.65ZM2.34 7.9a4.49 4.49 0 0 1 2.37-1.97V11.6a.77.77 0 0 0 .39.68l5.81 3.35-2.02 1.17a.08.08 0 0 1-.07 0l-4.83-2.79A4.5 4.5 0 0 1 2.34 7.9Zm16.6 3.86-5.84-3.37 2.02-1.16a.08.08 0 0 1 .07 0l4.83 2.79a4.49 4.49 0 0 1-.68 8.1v-5.68a.79.79 0 0 0-.4-.68Zm2.01-3.02-.14-.09-4.77-2.78a.78.78 0 0 0-.79 0L9.41 9.23V6.9a.07.07 0 0 1 .03-.06l4.83-2.79a4.5 4.5 0 0 1 6.68 4.69ZM8.31 12.86l-2.02-1.16a.08.08 0 0 1-.04-.06V6.07a4.5 4.5 0 0 1 7.38-3.45l-.14.08L8.7 5.46a.8.8 0 0 0-.39.68v6.72Zm1.1-2.36 2.6-1.5 2.6 1.5v3l-2.6 1.5-2.6-1.5v-3Z"
          fill="#10A37F"
        />
      </svg>
    );
  }

  // Claude terracotta sunburst
  if (key.includes('claude') || key.includes('anthropic')) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`shrink-0 ${className}`}>
        <g stroke="#D97757" strokeWidth="2.15" strokeLinecap="round">
          <line x1="12" y1="2.5" x2="12" y2="21.5" />
          <line x1="2.5" y1="12" x2="21.5" y2="12" />
          <line x1="5.3" y1="5.3" x2="18.7" y2="18.7" />
          <line x1="18.7" y1="5.3" x2="5.3" y2="18.7" />
          <line x1="8.3" y1="3.2" x2="15.7" y2="20.8" />
          <line x1="20.8" y1="8.3" x2="3.2" y2="15.7" />
        </g>
        <circle cx="12" cy="12" r="3.1" fill="#D97757" />
      </svg>
    );
  }

  // Gemini 4-point multicolor sparkle
  if (key.includes('gemini') || key.includes('banana')) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`shrink-0 ${className}`}>
        <defs>
          <linearGradient id="gemGrad" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#4285F4" />
            <stop offset="48%" stopColor="#9B72CB" />
            <stop offset="100%" stopColor="#D96570" />
          </linearGradient>
        </defs>
        <path
          d="M12 2C12.8 7.5 16.5 11.2 22 12C16.5 12.8 12.8 16.5 12 22C11.2 16.5 7.5 12.8 2 12C7.5 11.2 11.2 7.5 12 2Z"
          fill="url(#gemGrad)"
        />
      </svg>
    );
  }

  // 即梦 (Jimeng) violet-indigo dreamy orbital star
  if (key.includes('jimeng') || key.includes('即梦') || key.includes('seedream')) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`shrink-0 ${className}`}>
        <defs>
          <linearGradient id="jmGrad" x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#8B5CF6" />
            <stop offset="55%" stopColor="#6366F1" />
            <stop offset="100%" stopColor="#06B6D4" />
          </linearGradient>
        </defs>
        <path
          d="M12 2.5a9.5 9.5 0 1 0 9.5 9.5c0-1.4-.3-2.7-.85-3.88a5.8 5.8 0 0 1-7.77-4.77A9.4 9.4 0 0 0 12 2.5Z"
          fill="url(#jmGrad)"
        />
        <path
          d="M17.8 2.2c.35 1.85 1.45 2.95 3.3 3.3-1.85.35-2.95 1.45-3.3 3.3-.35-1.85-1.45-2.95-3.3-3.3 1.85-.35 2.95-1.45 3.3-3.3Z"
          fill="#8B5CF6"
        />
      </svg>
    );
  }

  // 豆包 (Doubao) cobalt-sky overlapping petal/orb emblem
  if (key.includes('doubao') || key.includes('豆包')) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`shrink-0 ${className}`}>
        <defs>
          <linearGradient id="dbGrad" x1="3" y1="4" x2="21" y2="20" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#2563EB" />
            <stop offset="100%" stopColor="#06B6D4" />
          </linearGradient>
        </defs>
        <circle cx="12" cy="12" r="9.2" fill="url(#dbGrad)" fillOpacity="0.16" />
        <path
          d="M12 4.2c4.4 0 7.8 3.2 7.8 7.5 0 4.5-3.5 8.1-8 8.1-3.1 0-5.8-1.7-7-4.4 1.6.9 3.6.7 5.2-.5 1.8-1.4 2.4-3.7 1.3-5.6-.7-1.2-2-1.8-3.4-1.7C9 5.3 10.4 4.2 12 4.2Z"
          fill="url(#dbGrad)"
        />
        <circle cx="9.2" cy="10.8" r="2.1" fill="#3B82F6" />
      </svg>
    );
  }

  // Liblib celadon-emerald geometric prism/aperture mark
  if (key.includes('liblib')) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`shrink-0 ${className}`}>
        <defs>
          <linearGradient id="libGrad" x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#0F5F5B" />
            <stop offset="100%" stopColor="#14B8A6" />
          </linearGradient>
        </defs>
        <path
          d="M12 2.5L20.5 7.4V16.6L12 21.5L3.5 16.6V7.4L12 2.5Z"
          fill="url(#libGrad)"
          fillOpacity="0.16"
          stroke="url(#libGrad)"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path
          d="M9 7.8V15.5H15.2"
          stroke="#0F5F5B"
          strokeWidth="2.3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="15.3" cy="9.2" r="1.8" fill="#14B8A6" />
      </svg>
    );
  }

  // Roco-AI golden 3D faceted diamond gem
  if (key.includes('roco')) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`shrink-0 ${className}`}>
        <defs>
          <linearGradient id="rocoGrad" x1="3" y1="4" x2="21" y2="20" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#D4A64A" />
            <stop offset="100%" stopColor="#9A6B22" />
          </linearGradient>
        </defs>
        <path
          d="M6.8 4.2H17.2L21.5 9.6L12 20.5L2.5 9.6L6.8 4.2Z"
          fill="url(#rocoGrad)"
          fillOpacity="0.2"
          stroke="url(#rocoGrad)"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
        <path d="M2.8 9.6H21.2M7.2 4.4L9.2 9.6L12 20.2L14.8 9.6L16.8 4.4" stroke="url(#rocoGrad)" strokeWidth="1.35" strokeLinejoin="round" />
      </svg>
    );
  }

  // DeepSeek blue ocean whale-wave emblem
  if (key.includes('deepseek')) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`shrink-0 ${className}`}>
        <path
          d="M3.5 13.5c1.2-4.6 5.4-7.5 10.1-7 2.8.3 5.2 1.9 6.6 4.1-1.3.4-2.4 1.2-3.1 2.3 1.3.2 2.5.8 3.4 1.8-1.8 2.8-5.1 4.6-8.9 4.5-4.3-.1-7.6-2.5-8.1-5.7Z"
          fill="#4D6BFE"
        />
        <circle cx="13.2" cy="10.8" r="1.3" fill="#FFFFFF" />
      </svg>
    );
  }

  // Flux / Kling / Wanxiang / ComfyUI clean geometric star mark
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`shrink-0 ${className}`}>
      <path
        d="M12 3L14.8 9.2L21 12L14.8 14.8L12 21L9.2 14.8L3 12L9.2 9.2L12 3Z"
        fill="#135B56"
        fillOpacity="0.2"
        stroke="#135B56"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12" r="2.2" fill="#135B56" />
    </svg>
  );
};
