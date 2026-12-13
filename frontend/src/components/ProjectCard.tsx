import {salePhase, usePresale, type Phase} from "../hooks/usePresale";
import {fmtAmount, fmtBps, fmtDate, fmtDuration, fmtPrice, fmtUsd} from "../lib/format";
import {Logo} from "./Header";

const BADGE: Record<Phase, {label: string; tone: string}> = {
  live: {label: "Live", tone: "border-signal-live/40 text-signal-live"},
  upcoming: {label: "Upcoming", tone: "border-sun/40 text-sun"},
  paused: {label: "Paused", tone: "border-signal-alert/40 text-signal-alert"},
  ended: {label: "Ended", tone: "border-rule text-ink-2"},
  soldout: {label: "Sold out", tone: "border-rule text-ink-2"},
  unconfigured: {label: "In preparation", tone: "border-rule text-ink-2"},
};

/** Fiche de la prévente : identité du projet, chiffres clés, échéance et collecte. */
export function ProjectCard() {
  const {data, now} = usePresale();
  if (!data) return <div className="h-[30rem] animate-pulse rounded-2xl border border-rule bg-sheet" aria-busy="true" />;

  const {sale, stages, token} = data;
  const phase = salePhase(sale, stages, now);
  const current = Number(sale.currentStage);
  const stage = stages[current];
  const next = stages[current + 1];
  const leftInStage = stage ? stage.tokensAvailable - stage.tokensSold : 0n;
  const offered = stages.reduce((sum, s) => sum + s.tokensAvailable, 0n);

  return (
    <article aria-labelledby="project-title" className="rounded-2xl border border-rule bg-sheet p-5 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <Logo className="h-12 w-12" />
          <div>
            <h3 id="project-title" className="font-display text-2xl leading-tight">
              {token.name}
            </h3>
            <p className="mono-label mt-1">{token.symbol}, ERC-20</p>
          </div>
        </div>
        <span className={`mono-label rounded-full border px-3 py-1 ${BADGE[phase].tone}`}>{BADGE[phase].label}</span>
      </div>

      <p className="mt-5 max-w-[62ch] leading-relaxed text-ink-2">
        {fmtAmount(offered, token.decimals, {compact: true})} {token.symbol} offered across {stages.length} price tiers,
        payable in USDT or ETH. {fmtBps(sale.tgeUnlockBps)} of tokens can be claimed at launch; the rest unlocks over
        the following {fmtDuration(sale.cliffDuration + sale.vestingDuration)}.
      </p>

      <dl className="mt-7 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-rule bg-rule sm:grid-cols-3">
        <Fact label="Current price" value={stage ? fmtPrice(stage.price) : "Sold out"} accent />
        <Fact label="Tier" value={stage ? `${current + 1} of ${stages.length}` : "All sold"} />
        <Fact label="Next tier" value={next ? fmtPrice(next.price) : "Last tier"} />
        <Fact label="Tier bonus" value={stage && stage.bonusBps > 0 ? `+${fmtBps(stage.bonusBps)}` : "None"} />
        <Fact label="Left at this price" value={fmtAmount(leftInStage, token.decimals, {compact: true})} />
        <Fact label="Per wallet" value={`${fmtUsd(sale.minPurchaseUsd, {compact: true})} to ${fmtUsd(sale.maxPurchasePerWallet, {compact: true})}`} />
      </dl>

      <Countdown
        phase={phase}
        start={Number(sale.startTime)}
        end={Number(sale.endTime)}
        claim={Number(sale.claimStartTime)}
        now={now}
        refunds={sale.refundsEnabled}
      />

      <RaiseGauge raised={sale.totalRaisedUsd} soft={sale.softCap} hard={sale.hardCap} escrow={sale.fundsMode === 1} />
    </article>
  );
}

function Fact({label, value, accent}: {label: string; value: string; accent?: boolean}) {
  return (
    <div className="min-w-0 bg-sheet px-4 py-3.5">
      <dt className="mono-label">{label}</dt>
      <dd className={`wide mt-1.5 break-words text-base sm:text-lg ${accent ? "text-sun" : ""}`}>{value}</dd>
    </div>
  );
}

function Countdown(props: {phase: Phase; start: number; end: number; claim: number; now: number; refunds: boolean}) {
  const {phase, start, end, claim, now, refunds} = props;
  let title: string;
  let target = 0;
  if (refunds) {
    title = "The presale ended below the soft cap: refunds are open.";
  } else if (phase === "upcoming") {
    title = "The presale opens in";
    target = start;
  } else if (phase === "live") {
    title = "The presale ends in";
    target = end;
  } else if (phase === "paused") {
    title = "Purchases are temporarily paused by the team.";
  } else if (phase === "unconfigured") {
    title = "The presale is not configured yet.";
  } else if (claim > now) {
    title = "Token claiming opens in";
    target = claim;
  } else {
    title = "Token claiming is open.";
  }

  const left = Math.max(0, target - now);
  const units = [
    {value: Math.floor(left / 86_400), label: "days"},
    {value: Math.floor((left % 86_400) / 3600), label: "hours"},
    {value: Math.floor((left % 3600) / 60), label: "minutes"},
    {value: left % 60, label: "seconds"},
  ];

  return (
    <div className="mt-7">
      <p className="font-semibold">{title}</p>
      {target > 0 && (
        <>
          <div className="mt-3 grid max-w-md grid-cols-4 gap-2" aria-hidden="true">
            {units.map((u) => (
              <div key={u.label} className="min-w-0 rounded-lg border border-rule bg-raised px-2 py-2.5 sm:px-3">
                <span className="wide block text-[1.75rem] leading-none">{String(u.value).padStart(2, "0")}</span>
                <span className="mono-label mt-1.5 block">{u.label}</span>
              </div>
            ))}
          </div>
          <p className="mono-label mt-2.5">Deadline: {fmtDate(target)}</p>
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
    <div className="mt-8">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p>
          <span className="wide text-2xl">{fmtUsd(raised)}</span>
          <span className="text-ink-2"> raised of {fmtUsd(hard, {compact: true})}</span>
        </p>
        <p className="mono-label">
          {reachedSoft ? "Soft cap reached" : `Soft cap: ${fmtUsd(soft, {compact: true})}`}
        </p>
      </div>
      <div
        className="relative mt-3 h-2.5 rounded-full bg-raised"
        role="progressbar"
        aria-label="Amount raised"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pct(raised))}
      >
        <div
          className="h-full rounded-full bg-gradient-to-r from-note to-foil"
          style={{width: `${Math.max(pct(raised), raised > 0n ? 1 : 0)}%`}}
        />
        {soft > 0n && (
          <span
            className="absolute -top-1.5 h-[1.375rem] w-0.5 rounded bg-sun"
            style={{left: `${pct(soft)}%`}}
            title="Soft cap"
            aria-hidden="true"
          />
        )}
      </div>
      {escrow && !reachedSoft && (
        <p className="mt-3 max-w-[64ch] text-sm leading-relaxed text-ink-2">
          Funds stay locked in the contract until the soft cap is reached. If it is not reached by the end, every buyer
          can get a refund.
        </p>
      )}
    </div>
  );
}
