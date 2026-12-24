import React, { useMemo } from 'react';

interface CelebrationBurstProps {
  active: boolean;
}

const COLORS = ['#2cc08e', '#e5ba5c', '#f5d27b', '#0b6e53', '#f28482', '#ffffff'];

/**
 * Lightweight, compositor-only celebration confetti overlay shown briefly
 * when a learner achieves ≥80% accuracy or wins a challenge.
 */
export const CelebrationBurst: React.FC<CelebrationBurstProps> = ({ active }) => {
  const pieces = useMemo(
    () =>
      Array.from({ length: 28 }, (_, idx) => {
        const left = ((idx * 37) % 94) + 3;
        const delay = (idx % 8) * 90;
        const duration = 1700 + (idx % 5) * 280;
        const rotate = (idx % 2 === 0 ? 1 : -1) * (180 + (idx % 4) * 90);
        const color = COLORS[idx % COLORS.length];
        const size = idx % 3 === 0 ? 9 : 7;
        return { id: idx, left, delay, duration, rotate, color, size };
      }),
    [],
  );

  if (!active) return null;

  return (
    <div
      aria-hidden="true"
      className="confetti-layer pointer-events-none fixed inset-0 z-50 overflow-hidden"
    >
      {pieces.map((p) => (
        <span
          key={p.id}
          className="confetti-piece absolute -top-4 rounded-sm"
          style={{
            left: `${p.left}%`,
            width: `${p.size}px`,
            height: `${Math.round(p.size * 1.4)}px`,
            backgroundColor: p.color,
            animationDelay: `${p.delay}ms`,
            animationDuration: `${p.duration}ms`,
            ['--confetti-rot' as string]: `${p.rotate}deg`,
          }}
        />
      ))}
    </div>
  );
};
