import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

export interface SelectOption {
  value: string;
  label: string;
  sublabel?: string;
  avatar?: string;
}

interface StudioSelectProps {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  buttonClassName?: string;
  size?: 'sm' | 'md';
  align?: 'left' | 'right';
  defaultOpen?: boolean;
  onClose?: () => void;
}

export const StudioSelect: React.FC<StudioSelectProps> = ({
  value,
  options,
  onChange,
  placeholder = '请选择',
  className = '',
  buttonClassName = '',
  size = 'md',
  align = 'left',
  defaultOpen = false,
  onClose,
}) => {
  const [open, setOpen] = useState(defaultOpen);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number; width: number; openUp: boolean }>({
    top: 0,
    left: 0,
    width: 180,
    openUp: false,
  });

  const selected = options.find((o) => o.value === value);

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const menuWidth = Math.max(rect.width, 196);
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < 240 && rect.top > 240;
    let left = align === 'right' ? rect.right - menuWidth : rect.left;
    if (left + menuWidth > window.innerWidth - 12) {
      left = Math.max(12, window.innerWidth - menuWidth - 12);
    }
    setPos({
      top: openUp ? rect.top - 6 : rect.bottom + 6,
      left,
      width: menuWidth,
      openUp,
    });
  };

  useLayoutEffect(() => {
    if (open) updatePosition();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
      onClose?.();
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        onClose?.();
      }
    };
    const handleResize = () => updatePosition();
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKey);
    window.addEventListener('resize', handleResize);
    window.addEventListener('scroll', handleResize, true);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKey);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('scroll', handleResize, true);
    };
  }, [open, onClose]);

  return (
    <div className={`relative inline-block ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (!next) onClose?.();
        }}
        className={`w-full inline-flex items-center justify-between gap-2 rounded-xl bg-white border transition-all cursor-pointer select-none ${
          open
            ? 'border-[#135B56] ring-2 ring-[#135B56]/12'
            : 'border-[#1A1D1C]/[0.09] hover:border-[#1A1D1C]/22'
        } ${
          size === 'sm' ? 'px-2.5 py-1.5 text-[11px]' : 'px-3 py-2 text-xs'
        } text-[#1A1D1C] shadow-[0_1px_2px_rgba(26,29,28,0.02)] ${buttonClassName}`}
      >
        <span className="flex items-center gap-1.5 min-w-0 truncate">
          {selected?.avatar && (
            <span className="w-4 h-4 rounded-full bg-[#135B56] text-white text-[9px] font-medium flex items-center justify-center shrink-0">
              {selected.avatar}
            </span>
          )}
          <span className="truncate font-medium">{selected ? selected.label : placeholder}</span>
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-[#868B87] shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180 text-[#135B56]' : ''
          }`}
        />
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              position: 'fixed',
              top: pos.openUp ? undefined : pos.top,
              bottom: pos.openUp ? window.innerHeight - pos.top : undefined,
              left: pos.left,
              minWidth: pos.width,
              maxWidth: 280,
              zIndex: 9999,
            }}
            className="rounded-2xl bg-white/98 backdrop-blur-xl border border-[#1A1D1C]/[0.08] shadow-[0_16px_44px_rgba(26,29,28,0.14),0_2px_8px_rgba(26,29,28,0.06)] p-1.5 max-h-64 overflow-y-auto"
          >
            {options.map((opt) => {
              const active = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                    onClose?.();
                  }}
                  className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-left text-xs transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#E9F3F1] text-[#135B56] font-medium'
                      : 'text-[#1A1D1C] hover:bg-[#F5F3EE]'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    {opt.avatar && (
                      <span
                        className={`w-5 h-5 rounded-full text-[10px] font-medium flex items-center justify-center shrink-0 ${
                          active ? 'bg-[#135B56] text-white' : 'bg-[#EAE6DD] text-[#1A1D1C]'
                        }`}
                      >
                        {opt.avatar}
                      </span>
                    )}
                    <span className="min-w-0">
                      <span className="block truncate">{opt.label}</span>
                      {opt.sublabel && (
                        <span className="block text-[10px] text-[#868B87] truncate">
                          {opt.sublabel}
                        </span>
                      )}
                    </span>
                  </span>
                  {active && <Check className="w-3.5 h-3.5 text-[#135B56] shrink-0" />}
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </div>
  );
};
