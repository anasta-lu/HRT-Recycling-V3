import React from 'react';

export function CircularTeamArtwork({ className = '' }: { className?: string }) {
  return (
    <div className={`relative ${className}`}>
      <div className="bg-[#4B3862] rounded-lg overflow-hidden border border-[#6E5799]/60">
        <svg
          width="100%"
          height="100%"
          viewBox="0 0 520 520"
          role="img"
          aria-label="Illustration of three Radical TG team members holding a laptop, monitor, and tablet for recycling"
          className="block w-full h-auto"
        >
          <path d="M40 520V230a90 90 0 0 1 180 0V520z" fill="#F2994A" />
          <path d="M300 520V230a90 90 0 0 1 180 0V520z" fill="#8DC63F" />
          <path d="M170 520V170a90 90 0 0 1 180 0V520z" fill="#5AAEE6" />
          <path d="M60 520V412a70 62 0 0 1 140 0V520z" fill="#EE7DB3" />
          <rect x="118" y="318" width="24" height="34" fill="#E8B48F" />
          <circle cx="130" cy="292" r="40" fill="#E8B48F" />
          <path d="M90 288a40 40 0 0 1 80 0c-8-14-24-22-40-22s-32 8-40 22z" fill="#2A1F38" />
          <circle cx="116" cy="296" r="4" fill="#2A1F38" />
          <circle cx="144" cy="296" r="4" fill="#2A1F38" />
          <path d="M118 310q12 12 24 0" stroke="#2A1F38" strokeWidth="4" fill="none" strokeLinecap="round" />
          <path d="M346 292a44 44 0 0 1 88 0v66h-88z" fill="#6B3E26" />
          <path d="M320 520V412a70 62 0 0 1 140 0V520z" fill="#7B5CD6" />
          <rect x="378" y="318" width="24" height="34" fill="#F1C9A5" />
          <circle cx="390" cy="292" r="40" fill="#F1C9A5" />
          <path d="M350 290a40 40 0 0 1 80 0c-14-6-28-20-34-30-8 14-26 26-46 30z" fill="#6B3E26" />
          <circle cx="376" cy="298" r="4" fill="#2A1F38" />
          <circle cx="404" cy="298" r="4" fill="#2A1F38" />
          <path d="M378 312q12 12 24 0" stroke="#2A1F38" strokeWidth="4" fill="none" strokeLinecap="round" />
          <path d="M180 520V382a80 70 0 0 1 160 0V520z" fill="#36B9AC" />
          <rect x="246" y="282" width="28" height="36" fill="#8D5A3B" />
          <circle cx="260" cy="250" r="44" fill="#8D5A3B" />
          <path d="M216 246a44 44 0 0 1 88 0c-10-16-28-24-44-24s-34 8-44 24z" fill="#2A1F38" />
          <circle cx="245" cy="254" r="4.5" fill="#2A1F38" />
          <circle cx="275" cy="254" r="4.5" fill="#2A1F38" />
          <path d="M246 270q14 14 28 0" stroke="#2A1F38" strokeWidth="4" fill="none" strokeLinecap="round" />
          <rect x="0" y="472" width="520" height="48" fill="#E7DDF0" />
          <rect x="190" y="356" width="140" height="102" rx="6" fill="#2A1F38" />
          <rect x="200" y="366" width="120" height="76" fill="#8DC63F" />
          <path
            d="M260 380l12 20h-24z M236 424h48"
            stroke="#FFFFFF"
            strokeWidth="5"
            fill="none"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <rect x="244" y="458" width="32" height="14" fill="#2A1F38" />
          <circle cx="188" cy="410" r="11" fill="#8D5A3B" />
          <circle cx="332" cy="410" r="11" fill="#8D5A3B" />
          <rect x="72" y="404" width="110" height="68" rx="4" fill="#FFFFFF" />
          <circle cx="127" cy="438" r="8" fill="#F2994A" />
          <circle cx="70" cy="440" r="10" fill="#E8B48F" />
          <circle cx="184" cy="440" r="10" fill="#E8B48F" />
          <rect x="352" y="380" width="80" height="104" rx="8" fill="#FFFFFF" />
          <rect x="361" y="390" width="62" height="80" rx="3" fill="#5AAEE6" />
          <circle cx="350" cy="430" r="10" fill="#F1C9A5" />
          <circle cx="434" cy="430" r="10" fill="#F1C9A5" />
          <rect x="18" y="482" width="30" height="12" rx="6" fill="#F2994A" />
          <rect x="40" y="496" width="26" height="12" rx="6" fill="#5AAEE6" />
          <circle cx="30" cy="506" r="7" fill="#7B5CD6" />
          <rect x="456" y="482" width="30" height="12" rx="6" fill="#EE7DB3" />
          <rect x="474" y="498" width="28" height="12" rx="6" fill="#8DC63F" />
          <circle cx="462" cy="504" r="7" fill="#36B9AC" />
        </svg>
      </div>
      <div className="mt-2.5 grid grid-cols-3 gap-2 text-center text-xs font-bold text-[#2A1F38]">
        <div className="bg-[#F2994A] py-1.5 px-2 rounded-sm">Collect</div>
        <div className="bg-[#5AAEE6] py-1.5 px-2 rounded-sm">Recover</div>
        <div className="bg-[#8DC63F] py-1.5 px-2 rounded-sm">Report</div>
      </div>
    </div>
  );
}

export function ErpFlowArtwork({ className = '' }: { className?: string }) {
  return (
    <div className={`bg-[#5AAEE6] rounded-md overflow-hidden ${className}`}>
      <svg
        width="100%"
        height="100%"
        viewBox="0 0 480 360"
        role="img"
        aria-label="Radical TG ERP flow from intake to job, invoice, and live margin"
        className="block w-full h-auto"
      >
        <g fill="none" stroke="#FFFFFF" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
          <rect x="40" y="70" width="110" height="80" rx="6" />
          <path d="M60 150v24M130 150v24M30 174h130" />
          <path d="M64 98h62M64 120h40" />
          <rect x="185" y="60" width="110" height="100" rx="6" />
          <path d="M205 90h70M205 112h50M205 134h60" />
          <rect x="330" y="70" width="110" height="80" rx="6" />
          <path d="M350 96h50M350 118h70" />
          <path d="M150 110h35M295 110h35" strokeDasharray="8 8" />
          <rect x="110" y="220" width="260" height="96" rx="6" />
          <path d="M110 248h260" />
          <path d="M140 296l40-22 36 12 50-30 40 14" />
          <path d="M240 160v60" strokeDasharray="8 8" />
        </g>
        <text x="95" y="56" textAnchor="middle" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="15" fontWeight="700" fill="#FFFFFF">
          Intake
        </text>
        <text x="240" y="46" textAnchor="middle" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="15" fontWeight="700" fill="#FFFFFF">
          Job
        </text>
        <text x="385" y="56" textAnchor="middle" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="15" fontWeight="700" fill="#FFFFFF">
          Invoice
        </text>
        <text x="240" y="240" textAnchor="middle" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="14" fontWeight="700" fill="#FFFFFF">
          Live margin
        </text>
      </svg>
    </div>
  );
}

export function EwasteStewardshipArtwork({ className = '' }: { className?: string }) {
  return (
    <div className={`bg-[#B7A3DA] rounded-md overflow-hidden ${className}`}>
      <svg
        width="100%"
        height="100%"
        viewBox="0 0 560 240"
        role="img"
        aria-label="Illustration of a laptop, phone and battery leading to a verified certificate of destruction"
        className="block w-full h-auto"
      >
        <g fill="none" stroke="#FFFFFF" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round">
          <rect x="60" y="70" width="130" height="86" rx="6" />
          <path d="M44 168h162l-12 14H56z" />
          <rect x="220" y="80" width="50" height="96" rx="8" />
          <path d="M238 162h14" />
          <rect x="292" y="104" width="36" height="72" rx="4" />
          <path d="M314 120l-10 18h12l-8 18" />
          <path d="M342 140h38" strokeDasharray="8 7" />
          <path d="M372 132l10 8-10 8" />
        </g>
        <rect x="302" y="96" width="16" height="8" fill="#FFFFFF" />
        <rect x="396" y="50" width="124" height="156" rx="6" fill="#FFFFFF" />
        <path d="M414 80h88M414 100h62M414 120h76M414 140h50" stroke="#B7A3DA" strokeWidth="5" strokeLinecap="round" />
        <circle cx="490" cy="176" r="18" fill="#4B3862" />
        <path d="M482 176l6 6 10-11" stroke="#FFFFFF" strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}
