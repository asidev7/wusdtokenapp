import {salePhase, usePresale, type Phase} from "../hooks/usePresale";
import {fmtBps, fmtPrice, fmtUsd} from "../lib/format";
import {Coin} from "./Coin";

const STATUS: Record<Phase, {label: string; tone: string}> = {
  live: {label: "Prévente ouverte", tone: "bg-signal-live"},
  upcoming: {label: "Prévente bientôt ouverte", tone: "bg-sun"},
  paused: {label: "Achats suspendus", tone: "bg-signal-alert"},
  ended: {label: "Prévente terminée", tone: "bg-ink-2"},
  soldout: {label: "Prévente épuisée", tone: "bg-ink-2"},
  unconfigured: {label: "Prévente en préparation", tone: "bg-ink-2"},
};

export function Hero() {
  const {data, now} = usePresale();

  const phase = data ? salePhase(data.sale, data.stages, now) : undefined;
  const symbol = data?.token.symbol ?? "MTK";
  const name = data?.token.name ?? "MonToken";
  const stage = data ? data.stages[Number(data.sale.currentStage)] : undefined;
  const first = data?.stages[0];
  const maxBonus = data ? data.stages.reduce((m, s) => (s.bonusBps > m ? s.bonusBps : m), 0) : 0;
  const over = phase === "ended" || phase === "soldout";

  let timer: {label: string; value: string} | undefined;
  if (data && phase === "live") timer = {label: "Fin dans", value: shortCountdown(Number(data.sale.endTime) - now)};
  else if (data && phase === "upcoming") timer = {label: "Ouverture dans", value: shortCountdown(Number(data.sale.startTime) - now)};

  return (
    <section id="accueil" aria-labelledby="hero-title" className="relative isolate scroll-mt-24 overflow-hidden bg-night">
      {/* Lueur violette au sol, sous la pièce. */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-2/3 bg-[radial-gradient(60%_70%_at_70%_100%,rgb(var(--note)/0.28),transparent_70%)]" />
      <div className="mx-auto grid max-w-page grid-cols-1 items-center gap-10 px-4 pb-16 pt-12 sm:px-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-6 lg:pb-24 lg:pt-20">
        <div>
          {phase && (
            <p className="mono-label inline-flex items-center gap-2 rounded-full border border-rule bg-sheet/70 px-3 py-1.5 text-ink">
              <span className={`h-1.5 w-1.5 rounded-full ${STATUS[phase].tone}`} aria-hidden="true" />
              {STATUS[phase].label}
            </p>
          )}
          <h1 id="hero-title" className="mt-6 max-w-[14ch] font-display text-[clamp(2.75rem,7vw,5.25rem)] leading-[0.98] tracking-[-0.01em]">
            {over ? `La prévente ${name} est terminée` : `Achetez vos ${symbol} avant le lancement`}
          </h1>
          <p className="mt-6 max-w-[52ch] text-lg leading-relaxed text-ink-2">
            {first
              ? `Paiement en USDT ou en ETH. Le prix démarre à ${fmtPrice(first.price)} et monte à chaque palier vendu${maxBonus > 0 ? ` ; les premiers acheteurs reçoivent jusqu'à ${fmtBps(maxBonus)} de jetons en bonus` : ""}.`
              : "Paiement en USDT ou en ETH. Le prix monte à chaque palier vendu."}
          </p>
          <div className="mt-9 flex flex-wrap gap-3">
            <a href={over ? "#espace" : "#acheter"} className="btn-primary px-6 py-3.5 text-base">
              {over ? "Réclamer mes jetons" : `Acheter des ${symbol}`}
            </a>
            <a href="#projets" className="btn-quiet px-6 py-3.5 text-base">
              Voir le projet
            </a>
          </div>

          {data && (
            <dl className="mt-12 grid max-w-xl grid-cols-3 gap-4 border-t border-rule pt-6">
              <Stat label="Prix actuel" value={stage ? fmtPrice(stage.price) : "Épuisé"} />
              <Stat label="Collectés" value={fmtUsd(data.sale.totalRaisedUsd, {compact: true})} />
              {timer ? <Stat label={timer.label} value={timer.value} /> : <Stat label="Objectif" value={fmtUsd(data.sale.hardCap, {compact: true})} />}
            </dl>
          )}
        </div>

        <Coin className="mx-auto w-full max-w-[22rem] sm:max-w-[28rem] lg:max-w-[34rem]" />
      </div>
    </section>
  );
}

/** Compte à rebours court pour tenir dans une colonne : « 29 j 23 h », « 4 h 09 min », « 09 min 12 s ». */
function shortCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const d = Math.floor(s / 86_400);
  const h = Math.floor((s % 86_400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  if (d > 0) return `${d} j ${pad(h)} h`;
  if (h > 0) return `${h} h ${pad(m)} min`;
  return `${pad(m)} min ${pad(s % 60)} s`;
}

function Stat({label, value}: {label: string; value: string}) {
  return (
    <div className="min-w-0">
      <dt className="mono-label">{label}</dt>
      <dd className="wide mt-2 truncate text-xl sm:text-2xl">{value}</dd>
    </div>
  );
}
