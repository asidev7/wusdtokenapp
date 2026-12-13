import {fmtAmount, fmtShortDate} from "../lib/format";

type Props = {
  total: bigint;
  decimals: number;
  symbol: string;
  claimStart: number;
  tgeBps: number;
  cliff: number;
  duration: number;
  now: number;
};

/** Même formule que `Presale.vestedAmountAt`, sur des nombres (affichage uniquement). */
function vestedShare(t: number, p: Omit<Props, "total" | "decimals" | "symbol" | "now">): number {
  if (p.claimStart === 0 || t < p.claimStart) return 0;
  const tge = p.tgeBps / 10_000;
  const linearStart = p.claimStart + p.cliff;
  if (t < linearStart) return tge;
  if (p.duration === 0 || t - linearStart >= p.duration) return 1;
  return tge + (1 - tge) * ((t - linearStart) / p.duration);
}

export function VestingChart(props: Props) {
  const {total, decimals, symbol, claimStart, cliff, duration, now} = props;
  if (claimStart === 0) {
    return <p className="mt-6 text-sm text-ink-2">Le calendrier s'affichera quand la date de lancement sera fixée.</p>;
  }

  const W = 560;
  const H = 200;
  const pad = {l: 8, r: 8, t: 16, b: 12};
  const span = cliff + duration;
  const from = claimStart - Math.max(span * 0.08, 86_400);
  const to = claimStart + span + Math.max(span * 0.08, 86_400);
  const x = (t: number) => pad.l + ((t - from) / (to - from)) * (W - pad.l - pad.r);
  const y = (share: number) => H - pad.b - share * (H - pad.t - pad.b);

  const steps = 120;
  const points: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = from + ((to - from) * i) / steps;
    points.push(`${x(t).toFixed(1)},${y(vestedShare(t, props)).toFixed(1)}`);
  }
  // Marches verticales exactes au TGE.
  const line = `M${x(from)},${y(0)} L${x(claimStart)},${y(0)} L${x(claimStart)},${y(props.tgeBps / 10_000)} ` +
    points.filter((_, i) => from + ((to - from) * i) / steps > claimStart).map((p) => `L${p}`).join(" ");

  const marks = [
    {t: claimStart, label: "Lancement"},
    ...(cliff > 0 ? [{t: claimStart + cliff, label: "Fin de la pause"}] : []),
    {t: claimStart + span, label: "Tout débloqué"},
  ];
  const nowInside = now > from && now < to;
  const nowShare = vestedShare(now, props);
  const nowAmount = (total * BigInt(Math.round(nowShare * 1e6))) / 1_000_000n;

  return (
    <figure className="mt-5">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-labelledby="vesting-title">
        <title id="vesting-title">
          Part débloquée de vos jetons dans le temps, de 0 au lancement jusqu'à 100 % le {fmtShortDate(claimStart + span)}
        </title>
        <line x1={pad.l} x2={W - pad.r} y1={y(0)} y2={y(0)} className="stroke-ink" strokeWidth="1" />
        <line x1={pad.l} x2={W - pad.r} y1={y(1)} y2={y(1)} className="stroke-rule" strokeDasharray="3 4" />
        <path d={`${line} L${x(to)},${y(0)} Z`} className="fill-note/15" />
        <path d={line} fill="none" className="stroke-note" strokeWidth="2.5" strokeLinejoin="round" />
        {marks.map((m) => (
          <g key={m.label}>
            <line x1={x(m.t)} x2={x(m.t)} y1={y(0)} y2={y(0) + 6} className="stroke-ink" />
          </g>
        ))}
        {nowInside && (
          <g>
            <line x1={x(now)} x2={x(now)} y1={pad.t} y2={y(0)} className="stroke-foil" strokeWidth="1.5" />
            <circle cx={x(now)} cy={y(nowShare)} r="4.5" className="fill-foil" />
          </g>
        )}
      </svg>
      <figcaption className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-2">
        {marks.map((m) => (
          <span key={m.label}>
            <span className="font-semibold text-ink">{m.label}</span> : {fmtShortDate(m.t)}
          </span>
        ))}
        {total > 0n && nowInside && (
          <span>
            <span className="font-semibold text-foil">Aujourd'hui</span> : {fmtAmount(nowAmount, decimals)} {symbol}
          </span>
        )}
      </figcaption>
    </figure>
  );
}
