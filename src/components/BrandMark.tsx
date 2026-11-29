import React from 'react';

interface BrandMarkProps {
  logoUrl?: string;
  size?: number;
  light?: boolean;
}

function isSafeLogoUrl(url?: string): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (trimmed.startsWith('/src/assets/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const BrandMark: React.FC<BrandMarkProps> = ({ logoUrl, size = 32, light = false }) => {
  if (isSafeLogoUrl(logoUrl)) {
    return (
      <img
        src={logoUrl}
        alt="Venkatgiri Restaurant"
        width={size}
        height={size}
        referrerPolicy="no-referrer"
        className="object-contain rounded"
        style={{ width: size, height: size }}
      />
    );
  }

  const strokeColor = light ? '#D99B52' : '#9A5B1F';
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect
        x="2"
        y="2"
        width="36"
        height="36"
        rx="8"
        stroke={strokeColor}
        strokeWidth="1.5"
      />
      <path
        d="M11 13L20 28L29 13"
        stroke={strokeColor}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M16 13L20 20L24 13"
        stroke={strokeColor}
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.7"
      />
      <circle cx="20" cy="9.5" r="1.5" fill={strokeColor} />
    </svg>
  );
};
