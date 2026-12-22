import React from 'react';

interface ToastProps {
  message: string | null;
}

export const Toast: React.FC<ToastProps> = ({ message }) => {
  if (!message) return null;

  return (
    <div
      className="no-print fixed left-1/2 bottom-24 lg:bottom-7 z-[60] -translate-x-1/2 max-w-[92vw] rounded-xl bg-emerald-deep px-5 py-2.5 text-sm font-medium text-white shadow-lg border border-white/10 animate-soft-enter"
      role="status"
      aria-live="polite"
    >
      {message}
    </div>
  );
};
