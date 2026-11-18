import React from 'react';

interface BrandMarkProps {
  size?: number;
  accentColor?: string;
  className?: string;
}

/**
 * Minimalist plain-text SVG brand mark featuring brackets and an active text cursor.
 */
export const BrandMark: React.FC<BrandMarkProps> = ({
  size = 20,
  accentColor = 'currentColor',
  className = '',
}) => {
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
      <rect
        x="1.75"
        y="1.75"
        width="20.5"
        height="20.5"
        rx="5.25"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeOpacity="0.28"
      />
      <path
        d="M9.25 6.75H6.75V17.25H9.25"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M14.75 6.75H17.25V17.25H14.75"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <line
        x1="12"
        y1="7"
        x2="12"
        y2="17"
        stroke={accentColor}
        strokeWidth="2.35"
        strokeLinecap="round"
      />
    </svg>
  );
};
