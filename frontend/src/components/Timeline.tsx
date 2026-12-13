import {usePresale} from "../hooks/usePresale";
import {fmtBps, fmtDate, fmtDuration, fmtPrice, fmtShortDate} from "../lib/format";

type Milestone = {at: number; title: string; detail: string};

/** Les jalons de la prévente et du déblocage, lus sur le contrat. */
export function Timeline() {
  const {data, now} = usePresale();
  if (!data) return null;

  const {sale, stages} = data;
  const start = Number(sale.startTime);
  const end = Number(sale.endTime);
  const claim = Number(sale.claimStartTime);
  const cliff = Number(sale.cliffDuration);
  const vesting = Number(sale.vestingDuration);

  if (start === 0) {
    return <p className="text-ink-2">Le calendrier sera publié quand les dates de la prévente seront fixées.</p>;
  }

  const tge = `${fmtBps(sale.tgeUnlockBps)} de vos jetons deviennent réclamables.`;
  const items: Milestone[] = [
    {at: start, title: "Ouverture", detail: stages[0] ? `Premier palier à ${fmtPrice(stages[0].price)}.` : "Début des achats."},
  ];
  if (claim > 0 && claim === end) {
    items.push({at: end, title: "Fin de la prévente et lancement", detail: tge});
  } else {
    items.push({at: end, title: "Fin de la prévente", detail: "Plus aucun achat n'est possible."});
    if (claim > 0) items.push({at: claim, title: "Lancement du jeton", detail: tge});
  }
  if (claim > 0 && cliff > 0) {
    items.push({at: claim + cliff, title: "Fin de la pause", detail: `Le reste se débloque chaque seconde pendant ${fmtDuration(vesting)}.`});
  }
  if (claim > 0) {
    items.push({at: claim + cliff + vesting, title: "Tout est débloqué", detail: "Vous pouvez réclamer la totalité de vos jetons."});
  }

  const nextIndex = items.findIndex((m) => m.at > now);

  return (
    <ol
      className="grid grid-cols-1 sm:[grid-template-columns:repeat(var(--cols),minmax(0,1fr))]"
      style={{"--cols": items.length} as React.CSSProperties}
    >
      {items.map((m, i) => {
        const state = m.at <= now ? "past" : i === nextIndex ? "next" : "future";
        return (
          <li
            key={m.title}
            className={`relative border-l-2 pb-8 pl-6 last:pb-0 sm:border-l-0 sm:border-t-2 sm:pb-0 sm:pl-0 sm:pr-6 sm:pt-6 ${
              state === "past" ? "border-note" : "border-rule"
            }`}
          >
            <span
              className={`absolute -left-[7px] top-0.5 h-3 w-3 rounded-full sm:-top-[7px] sm:left-0 ${
                state === "past" ? "bg-note" : state === "next" ? "bg-foil ring-4 ring-foil/20" : "border-2 border-rule bg-paper"
              }`}
              aria-hidden="true"
            />
            <p className={`text-sm font-semibold ${state === "next" ? "text-foil" : "text-ink-2"}`}>
              {state === "past" ? "Passé" : state === "next" ? "Prochaine étape" : "À venir"}
            </p>
            <h3 className="semiwide mt-1 text-lg font-bold leading-snug">{m.title}</h3>
            <p className="num mt-1 font-medium" title={fmtDate(m.at)}>
              {fmtShortDate(m.at)}
            </p>
            <p className="mt-2 max-w-[32ch] text-sm leading-relaxed text-ink-2">{m.detail}</p>
          </li>
        );
      })}
    </ol>
  );
}
