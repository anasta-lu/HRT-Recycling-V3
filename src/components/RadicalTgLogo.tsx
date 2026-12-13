import React from 'react';

interface RadicalTgLogoProps {
  variant?: 'dark' | 'light' | 'mono';
  size?: 'sm' | 'md' | 'lg';
  subtitle?: string;
  showWordmark?: boolean;
  boxed?: boolean;
}

export function RadicalTgLogo({
  variant = 'light',
  size = 'md',
  subtitle = 'Building What’s Next',
  showWordmark = true,
  boxed = true,
}: RadicalTgLogoProps) {
  const boxDim =
    size === 'lg' ? 'w-11 h-11 rounded-[11px]' : size === 'sm' ? 'w-8 h-8 rounded-lg' : 'w-9 h-9 rounded-[9px]';
  const iconDim =
    size === 'lg'
      ? boxed
        ? 'w-9 h-9'
        : 'w-11 h-11'
      : size === 'sm'
      ? boxed
        ? 'w-6 h-6'
        : 'w-8 h-8'
      : boxed
      ? 'w-7 h-7'
      : 'w-9 h-9';

  const titleSize =
    size === 'lg' ? 'text-[19px]' : size === 'sm' ? 'text-[15px]' : 'text-[17px]';
  const primaryText = variant === 'dark' ? 'text-white' : 'text-[#2A1F38]';
  const subText = variant === 'dark' ? 'text-[#E2D9EC]' : 'text-[#5B5367]';

  const isMono = variant === 'mono';
  const chipColor = isMono
    ? '#2A1F38'
    : boxed || variant === 'dark'
    ? '#E7DDF0'
    : '#4B3862';

  const mark = (
    <svg
      viewBox="0 0 100 100"
      className={`${iconDim} shrink-0`}
      role="img"
      aria-label="Radical TG circular system mark"
    >
      <g
        fill="none"
        strokeWidth="9"
        strokeLinecap="round"
      >
        <path
          d="M55.9 16.5A34 34 0 0 1 81.9 61.6"
          stroke={isMono ? '#2A1F38' : '#F2994A'}
        />
        <path
          d="M76 71.9A34 34 0 0 1 24 71.9"
          stroke={isMono ? '#2A1F38' : '#5AAEE6'}
        />
        <path
          d="M18.1 61.6A34 34 0 0 1 44.1 16.5"
          stroke={isMono ? '#2A1F38' : '#8DC63F'}
        />
      </g>
      <path
        d="M79.5 68.2L87.5 63.7 76.3 59.5z"
        fill={isMono ? '#2A1F38' : '#F2994A'}
      />
      <path
        d="M19.5 66.5L19.4 75.8 28.6 68z"
        fill={isMono ? '#2A1F38' : '#5AAEE6'}
      />
      <path
        d="M51 15.3L43.1 10.6 45.1 22.4z"
        fill={isMono ? '#2A1F38' : '#8DC63F'}
      />
      <rect x="40" y="40" width="20" height="20" rx="4" fill={chipColor} />
      {!boxed && (
        <path
          d="M45 34v6M55 34v6M45 60v6M55 60v6M34 45h6M34 55h6M60 45h6M60 55h6"
          stroke={chipColor}
          strokeWidth="3"
          strokeLinecap="round"
        />
      )}
    </svg>
  );

  return (
    <div className="flex items-center gap-2.5 min-w-0">
      {boxed && !isMono ? (
        <span
          className={`${boxDim} bg-[#4B3862] inline-flex items-center justify-center shrink-0 ring-1 ring-white/10`}
        >
          {mark}
        </span>
      ) : (
        mark
      )}

      {showWordmark && (
        <div className="min-w-0 leading-tight">
          <div
            className={`font-display ${titleSize} font-bold tracking-tight truncate ${primaryText}`}
          >
            Radical TG
          </div>
          {subtitle && (
            <div className={`text-[11px] font-medium truncate ${subText}`}>
              {subtitle}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
