import {salePhase, usePresale, type Phase} from "../hooks/usePresale";
import {fmtAmount, fmtBps, fmtDate, fmtPrice, fmtUsd} from "../lib/format";

export function Hero() {
  const {data, now} = usePresale();
  if (!data) return <HeroSkeleton />;

  const {sale, stages, token} = data;
  const phase = salePhase(sale, stages, now);
  const current = Number(sale.currentStage);
  const stage = stages[current];
  const next = stages[current + 1];
  const leftInStage = stage ? stage.tokensAvailable - stage.tokensSold : 0n;

  return (
    <section aria-labelledby="price-heading">
      <p className="text-on-vault-2">
        {phase === "soldout" ? "Tous les paliers sont vendus" : `Palier ${current + 1} sur ${stages.length} de la prévente`}
      </p>
      <h1 id="price-heading" className="mt-2">
        <span className="sr-only">Prix actuel du jeton {token.symbol} : </span>
        <span className="wide block text-[clamp(3.5rem,12vw,8.25rem)] font-black leading-[0.86] tracking-tight text-on-vault">
          {stage ? fmtPrice(stage.price) : "Épuisé"}
        </span>
        {stage && <span className="mt-4 block text-lg text-on-vault-2">par {token.symbol}</span>}
      </h1>

      {stage && (
        <dl className="mt-8 grid max-w-xl grid-cols-3 gap-4 border-t border-on-vault/15 pt-4">
          <Fact label="Bonus du palier" value={stage.bonusBps > 0 ? `+${fmtBps(stage.bonusBps)}` : "Aucun"} />
          <Fact label="Restant à ce prix" value={fmtAmount(leftInStage, token.decimals, {compact: true})} />
          <Fact label="Palier suivant" value={next ? fmtPrice(next.price) : "Dernier palier"} />
        </dl>
      )}

      <Countdown
        phase={phase}
        start={Number(sale.startTime)}
        end={Number(sale.endTime)}
        claim={Number(sale.claimStartTime)}
        now={now}
        refunds={sale.refundsEnabled}
      />

      <RaiseGauge raised={sale.totalRaisedUsd} soft={sale.softCap} hard={sale.hardCap} escrow={sale.fundsMode === 1} />
    </section>
  );
}

function Fact({label, value}: {label: string; value: string}) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-on-vault-2">{label}</dt>
      <dd className="wide mt-1 truncate text-lg font-bold text-on-vault sm:text-xl">{value}</dd>
    </div>
  );
}

function Countdown(props: {phase: Phase; start: number; end: number; claim: number; now: number; refunds: boolean}) {
  const {phase, start, end, claim, now, refunds} = props;
  let title: string;
  let target = 0;
  let tone = "bg-gold";
  if (refunds) {
    title = "Prévente terminée sans atteindre l'objectif minimal : les remboursements sont ouverts";
    tone = "bg-signal-alert";
  } else if (phase === "upcoming") {
    title = "La prévente ouvre dans";
    target = start;
  } else if (phase === "live") {
    title = "Prévente ouverte, elle se termine dans";
    target = end;
    tone = "bg-signal-live";
  } else if (phase === "paused") {
    title = "Achats suspendus temporairement par l'équipe";
    tone = "bg-signal-alert";
  } else if (phase === "unconfigured") {
    title = "La prévente n'est pas encore configurée";
  } else if (claim > now) {
    title = "Prévente terminée, réclamation des jetons dans";
    target = claim;
  } else {
    title = "Prévente terminée, la réclamation des jetons est ouverte";
  }

  const left = Math.max(0, target - now);
  const units = [
    {value: Math.floor(left / 86_400), label: "jours"},
    {value: Math.floor((left % 86_400) / 3600), label: "heures"},
    {value: Math.floor((left % 3600) / 60), label: "minutes"},
    {value: left % 60, label: "secondes"},
  ];

  return (
    <div className="mt-9">
      <p className="flex items-center gap-2.5 font-semibold text-on-vault">
        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${tone}`} aria-hidden="true" />
        {title}
      </p>
      {target > 0 && (
        <>
          <div className="mt-3 flex flex-wrap gap-2" aria-hidden="true">
            {units.map((u) => (
              <div key={u.label} className="w-[4.75rem] rounded-lg border border-on-vault/15 bg-vault-2/70 px-3 pb-2 pt-2.5 sm:w-[5.5rem]">
                <span className="wide block text-[1.75rem] font-extrabold leading-none text-on-vault sm:text-[2.1rem]">
                  {String(u.value).padStart(2, "0")}
                </span>
                <span className="mt-1.5 block text-xs text-on-vault-2">{u.label}</span>
              </div>
            ))}
          </div>
          <p className="mt-2.5 text-sm text-on-vault-2">Échéance : {fmtDate(target)}</p>
        </>
      )}
    </div>
  );
}

function RaiseGauge({raised, soft, hard, escrow}: {raised: bigint; soft: bigint; hard: bigint; escrow: boolean}) {
  if (hard === 0n) return null;
  const pct = (v: bigint) => Math.min(100, Number((v * 10_000n) / hard) / 100);
  const reachedSoft = raised >= soft;
  return (
    <div className="mt-10 max-w-xl">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p>
          <span className="wide text-2xl font-extrabold text-on-vault">{fmtUsd(raised)}</span>
          <span className="text-on-vault-2"> collectés sur {fmtUsd(hard, {compact: true})}</span>
        </p>
        <p className="text-sm text-on-vault-2">
          {reachedSoft ? "Objectif minimal atteint" : `Objectif minimal : ${fmtUsd(soft, {compact: true})}`}
        </p>
      </div>
      <div
        className="relative mt-3 h-2.5 rounded-full bg-on-vault/10"
        role="progressbar"
        aria-label="Montant collecté"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pct(raised))}
      >
        <div className="h-full rounded-full bg-gold" style={{width: `${Math.max(pct(raised), raised > 0n ? 1 : 0)}%`}} />
        {soft > 0n && (
          <span
            className="absolute -top-1.5 h-[1.375rem] w-0.5 rounded bg-on-vault"
            style={{left: `${pct(soft)}%`}}
            title="Objectif minimal"
            aria-hidden="true"
          />
        )}
      </div>
      {escrow && !reachedSoft && (
        <p className="mt-3 text-sm leading-relaxed text-on-vault-2">
          Les fonds restent bloqués dans le contrat jusqu'à l'objectif minimal. S'il n'est pas atteint à la fin, chaque
          acheteur peut se faire rembourser.
        </p>
      )}
    </div>
  );
}

function HeroSkeleton() {
  return (
    <section aria-busy="true" className="animate-pulse">
      <div className="h-5 w-40 rounded bg-on-vault/10" />
      <div className="mt-4 h-28 w-3/4 rounded bg-on-vault/10" />
      <div className="mt-10 h-24 max-w-xl rounded bg-on-vault/10" />
      <div className="mt-10 h-16 max-w-xl rounded bg-on-vault/10" />
    </section>
  );
}
