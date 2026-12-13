import {memo} from "react";

/**
 * Rosace guillochée, le motif de sécurité des billets de banque : chaque anneau superpose plusieurs copies
 * d'un cercle ondulé, décalées d'une fraction d'onde, ce qui tresse les lignes entre elles.
 */
type Ring = {radius: number; amplitude: number; waves: number; copies: number; tone: "gold" | "light"; opacity: number; delay: number};

const RINGS: Ring[] = [
  {radius: 432, amplitude: 26, waves: 26, copies: 8, tone: "gold", opacity: 0.34, delay: 0},
  {radius: 335, amplitude: 42, waves: 17, copies: 8, tone: "light", opacity: 0.13, delay: 180},
  {radius: 208, amplitude: 48, waves: 11, copies: 7, tone: "gold", opacity: 0.28, delay: 360},
  {radius: 92, amplitude: 66, waves: 8, copies: 6, tone: "light", opacity: 0.12, delay: 540},
];

function wavyCircle(ring: Ring, phase: number): string {
  const steps = Math.max(180, ring.waves * 14);
  let d = "";
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const r = ring.radius + ring.amplitude * Math.sin(ring.waves * t + phase);
    d += `${i === 0 ? "M" : "L"}${(r * Math.cos(t)).toFixed(1)} ${(r * Math.sin(t)).toFixed(1)}`;
  }
  return `${d}Z`;
}

const PATHS = RINGS.flatMap((ring) =>
  Array.from({length: ring.copies}, (_, k) => ({ring, d: wavyCircle(ring, (2 * Math.PI * k) / ring.copies)})),
);

export const Guilloche = memo(function Guilloche({className = ""}: {className?: string}) {
  return (
    <svg viewBox="-500 -500 1000 1000" className={`engrave ${className}`} aria-hidden="true" focusable="false">
      {PATHS.map(({ring, d}, i) => (
        <path
          key={i}
          d={d}
          pathLength={1}
          fill="none"
          stroke={ring.tone === "gold" ? "rgb(var(--gold))" : "rgb(var(--on-vault))"}
          strokeOpacity={ring.opacity}
          strokeWidth={1.1}
          style={{animationDelay: `${ring.delay}ms`}}
        />
      ))}
    </svg>
  );
});
