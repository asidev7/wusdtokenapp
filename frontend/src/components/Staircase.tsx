import type {Stage} from "../hooks/usePresale";
import {fmtAmount, fmtBps, fmtPrice} from "../lib/format";

/**
 * L'escalier des prix : une marche par palier, hauteur proportionnelle au prix,
 * remplissage proportionnel aux jetons déjà attribués dans le palier.
 */
export function Staircase({stages, current, decimals}: {stages: readonly Stage[]; current: number; decimals: number}) {
  const maxPrice = stages.reduce((m, s) => (s.price > m ? s.price : m), 0n);
  if (stages.length === 0 || maxPrice === 0n) return null;

  const steps = stages.map((s, i) => ({
    stage: s,
    // 22 % de hauteur minimale pour que la première marche reste lisible.
    height: 22 + (78 * Number((s.price * 1000n) / maxPrice)) / 1000,
    sold: s.tokensAvailable === 0n ? 0 : Number((s.tokensSold * 1000n) / s.tokensAvailable) / 10,
    state: i < current ? "past" : i === current ? "current" : "future",
  }));

  return (
    <figure>
      {/* Le haut de la grille réserve la place des étiquettes de prix au-dessus de la plus haute marche. */}
      <ol className="flex h-72 items-end gap-2 pt-14 sm:h-96 sm:gap-3" aria-hidden="true">
        {steps.map(({stage, height, sold, state}, i) => (
          <li key={i} className="relative h-full min-w-0 flex-1">
            <div className="absolute inset-x-0 min-w-0" style={{bottom: `calc(${height}% + 0.625rem)`}}>
              <span
                className={`wide block truncate text-sm font-bold sm:text-lg ${
                  state === "current" ? "text-foil" : state === "past" ? "text-ink-2" : "text-ink"
                }`}
              >
                {fmtPrice(stage.price)}
              </span>
              {stage.bonusBps > 0 && (
                <span className="block truncate text-xs text-ink-2 sm:text-sm">
                  +{fmtBps(stage.bonusBps)}
                  <span className="hidden sm:inline"> de bonus</span>
                </span>
              )}
            </div>
            <div
              className={`absolute inset-x-0 bottom-0 overflow-hidden rounded-t-md ${
                state === "current"
                  ? "border-2 border-b-0 border-foil bg-sheet"
                  : state === "past"
                    ? "bg-note-deep"
                    : "hatch border border-b-0 border-rule bg-sheet/70"
              }`}
              style={{height: `${height}%`}}
            >
              {state === "current" && (
                <>
                  <div className="absolute inset-x-0 bottom-0 bg-note" style={{height: `${sold}%`}} />
                  <span className="absolute inset-x-0 top-2.5 text-center text-xs font-semibold text-foil sm:text-sm">
                    Prix actuel
                  </span>
                </>
              )}
            </div>
          </li>
        ))}
      </ol>
      <ol className="flex gap-2 border-t-2 border-ink pt-2 sm:gap-3" aria-hidden="true">
        {steps.map(({stage, state}, i) => (
          <li key={i} className="min-w-0 flex-1 text-xs text-ink-2 sm:text-sm">
            <span className="font-semibold text-ink">Palier {i + 1}</span>
            <span className="num hidden truncate sm:block">
              {state === "past"
                ? "Clôturé"
                : `${fmtAmount(stage.tokensSold, decimals, {compact: true})} / ${fmtAmount(stage.tokensAvailable, decimals, {compact: true})}`}
            </span>
          </li>
        ))}
      </ol>
      <figcaption className="sr-only">
        {stages
          .map(
            (s, i) =>
              `Palier ${i + 1} : ${fmtPrice(s.price)}, ${fmtAmount(s.tokensSold, decimals)} sur ${fmtAmount(s.tokensAvailable, decimals)} jetons attribués`,
          )
          .join(". ")}
      </figcaption>
    </figure>
  );
}
