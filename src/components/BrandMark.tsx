import React from 'react';

interface BrandMarkProps {
  size?: number;
  accentColor?: string;
  className?: string;
}

/**
 * Canonical YAPTO app mark: dark rounded badge (#121316), light brackets (#e2e8f0),
 * and fixed cyan cursor (#38bdf8) matching README, browser favicons, and app lists.
 */
export const BrandMark: React.FC<BrandMarkProps> = ({ size = 20, className = '' }) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      <rect width="24" height="24" rx="6" fill="#121316" />
      <rect
        x="0.5"
        y="0.5"
        width="23"
        height="23"
        rx="5.5"
        stroke="#ffffff"
        strokeOpacity="0.14"
        strokeWidth="0.9"
      />
      <path
        d="M9.25 6.75H6.75V17.25H9.25"
        stroke="#e2e8f0"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M14.75 6.75H17.25V17.25H14.75"
        stroke="#e2e8f0"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <line
        x1="12"
        y1="7"
        x2="12"
        y2="17"
        stroke="#38bdf8"
        strokeWidth="2.35"
        strokeLinecap="round"
      />
    </svg>
  );
};
