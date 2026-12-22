import React from 'react';

interface BrandMarkProps {
  className?: string;
}

/**
 * Custom geometric emblem for প্রজ্ঞাচর্চা:
 * Open-book silhouette paired with a radiant 4-point wisdom star in emerald & brushed gold.
 */
export const BrandMark: React.FC<BrandMarkProps> = ({ className = 'h-11 w-11' }) => (
  <svg
    viewBox="0 0 44 44"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="prg-bg" x1="4" y1="2" x2="40" y2="42" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#075e46" />
        <stop offset="100%" stopColor="#033325" />
      </linearGradient>
      <linearGradient id="prg-gold" x1="12" y1="8" x2="32" y2="36" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#fae7a5" />
        <stop offset="55%" stopColor="#e0b24d" />
        <stop offset="100%" stopColor="#b88220" />
      </linearGradient>
    </defs>

    {/* Outer badge */}
    <rect x="1.5" y="1.5" width="41" height="41" rx="11.5" fill="url(#prg-bg)" />
    <rect
      x="1.5"
      y="1.5"
      width="41"
      height="41"
      rx="11.5"
      stroke="url(#prg-gold)"
      strokeOpacity="0.65"
      strokeWidth="1.5"
    />
    <rect
      x="4.5"
      y="4.5"
      width="35"
      height="35"
      rx="9"
      stroke="#f6df98"
      strokeOpacity="0.16"
      strokeWidth="0.9"
    />

    {/* Radiant 4-point wisdom star (প্রজ্ঞার আলো) */}
    <path
      d="M22 9.5L23.55 13.75L27.8 15.3L23.55 16.85L22 21.1L20.45 16.85L16.2 15.3L20.45 13.75L22 9.5Z"
      fill="url(#prg-gold)"
    />

    {/* Stylized open book pages (চর্চা) */}
    <path
      d="M11.5 22.8C14.7 21.7 18.6 22.2 21.3 24.4V33.6C18.5 31.6 14.8 31.2 11.5 32.1V22.8Z"
      stroke="url(#prg-gold)"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
    <path
      d="M32.5 22.8C29.3 21.7 25.4 22.2 22.7 24.4V33.6C25.5 31.6 29.2 31.2 32.5 32.1V22.8Z"
      stroke="url(#prg-gold)"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
    {/* Subtle book spine & base arc */}
    <path
      d="M22 24.6V33.8"
      stroke="#fae7a5"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeOpacity="0.85"
    />
  </svg>
);
