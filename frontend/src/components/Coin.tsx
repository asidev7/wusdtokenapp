/** La pièce du jeton, frappée de la marque en escalier (les paliers de prix), en apesanteur au-dessus de son ombre. */
const TICKS = Array.from({length: 72}, (_, i) => (i * 360) / 72);

export function Coin({className = ""}: {className?: string}) {
  return (
    <div className={`relative ${className}`} aria-hidden="true">
      {/* Halo violet derrière la pièce. */}
      <div className="absolute inset-[8%] rounded-full bg-[radial-gradient(circle,rgb(var(--note)/0.55),rgb(var(--note)/0.18)_45%,transparent_70%)] blur-2xl" />
      <svg viewBox="0 0 400 400" className="relative w-full">
        <defs>
          <linearGradient id="coin-rim" x1="0.15" y1="0.05" x2="0.85" y2="0.95">
            <stop offset="0" stopColor="#d9c2ff" />
            <stop offset="0.35" stopColor="#b073ff" />
            <stop offset="0.7" stopColor="#724ce8" />
            <stop offset="1" stopColor="#2e1b70" />
          </linearGradient>
          <radialGradient id="coin-face" cx="0.38" cy="0.32" r="0.8">
            <stop offset="0" stopColor="#4a3496" />
            <stop offset="0.55" stopColor="#241a52" />
            <stop offset="1" stopColor="#121020" />
          </radialGradient>
          <linearGradient id="coin-mark" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0" stopColor="#efefe5" />
            <stop offset="1" stopColor="#d9c2ff" />
          </linearGradient>
        </defs>

        {/* Orbites. */}
        <ellipse cx="200" cy="200" rx="188" ry="62" fill="none" stroke="#b073ff" strokeOpacity="0.28" transform="rotate(-18 200 200)" />
        <ellipse cx="200" cy="200" rx="170" ry="170" fill="none" stroke="#efefe5" strokeOpacity="0.07" strokeDasharray="2 7" />
        <circle cx="37" cy="231" r="4" fill="#ffd058" transform="rotate(-18 200 200)" />

        {/* Ombre portée. */}
        <ellipse cx="200" cy="372" rx="92" ry="11" fill="#000" opacity="0.55" />

        <g className="float">
          {/* Tranche (décalée vers le bas) puis avers. */}
          <circle cx="200" cy="208" r="128" fill="#2a1866" />
          <circle cx="200" cy="200" r="128" fill="url(#coin-rim)" />
          <circle cx="200" cy="200" r="108" fill="url(#coin-face)" />
          {/* Crénelage de la tranche. */}
          <g stroke="#efefe5" strokeOpacity="0.35" strokeWidth="1.4">
            {TICKS.map((deg) => (
              <line key={deg} x1="200" y1="78" x2="200" y2="86" transform={`rotate(${deg} 200 200)`} />
            ))}
          </g>
          <circle cx="200" cy="200" r="96" fill="none" stroke="#b073ff" strokeOpacity="0.45" />
          {/* Marque : les paliers de prix. */}
          <path
            d="M138 250h31v-31h31v-31h31v-31h31"
            fill="none"
            stroke="url(#coin-mark)"
            strokeWidth="15"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Reflet. */}
          <path d="M112 150a100 100 0 0 1 88-58" fill="none" stroke="#fff" strokeOpacity="0.35" strokeWidth="5" strokeLinecap="round" />
        </g>
      </svg>
    </div>
  );
}
