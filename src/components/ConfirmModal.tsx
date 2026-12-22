import React, { useEffect } from 'react';
import { AlertTriangle } from 'lucide-react';
import type { ConfirmModalState } from '../types';

interface ConfirmModalProps {
  state: ConfirmModalState | null;
  onClose: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({ state, onClose }) => {
  useEffect(() => {
    if (!state) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [state, onClose]);

  if (!state) return null;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#091812]/50 backdrop-blur-[2px] p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
    >
      <div className="animate-modal-enter w-full max-w-md rounded-3xl bg-surface p-6 shadow-[0_24px_60px_-16px_rgba(7,22,16,0.38)] border border-line">
        <div className="flex items-start gap-3.5">
          {state.destructive && (
            <div className="shrink-0 mt-0.5 flex h-10 w-10 items-center justify-center rounded-xl bg-bad-bg text-bad border border-bad-line">
              <AlertTriangle className="h-5 w-5" />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-[15.5px] font-semibold leading-relaxed text-ink">
              {state.message}
            </p>
          </div>
        </div>
        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary h-10 px-4 text-sm text-ink-muted"
          >
            {state.cancelLabel || 'Cancel · বাতিল'}
          </button>
          <button
            type="button"
            onClick={() => {
              const fn = state.onConfirm;
              onClose();
              fn();
            }}
            className={
              state.destructive
                ? 'inline-flex h-10 items-center justify-center rounded-xl border border-[#961c12] bg-bad px-4 text-sm font-semibold text-white shadow-[0_3px_10px_-2px_rgba(180,35,24,0.4)] transition-all duration-150 hover:bg-[#961c12] active:scale-[0.985] cursor-pointer whitespace-nowrap'
                : 'btn-primary h-10 px-4 text-sm'
            }
          >
            {state.confirmLabel || 'OK · ঠিক আছে'}
          </button>
        </div>
      </div>
    </div>
  );
};
