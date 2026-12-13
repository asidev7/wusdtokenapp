import {usePresale} from "../hooks/usePresale";
import {fmtBps, fmtDuration, fmtPrice, fmtShortDate, fmtUsd, shortAddress} from "../lib/format";

/** Questions fréquentes, dont les réponses reprennent les paramètres réels du contrat. */
export function Faq() {
  const {data} = usePresale();
  if (!data) return null;

  const {sale, stages, token} = data;
  const claim = Number(sale.claimStartTime);
  const cliff = Number(sale.cliffDuration);
  const first = stages[0];
  const last = stages[stages.length - 1];

  const items: {q: string; a: string}[] = [
    {
      q: "When will I receive my tokens?",
      a:
        `Your ${token.symbol} are reserved in the contract as soon as you buy. ` +
        (claim > 0 ? `From ${fmtShortDate(claim)}, ` : "At token launch, ") +
        `${fmtBps(sale.tgeUnlockBps)} can be claimed` +
        (cliff > 0
          ? `; after a ${fmtDuration(cliff)} cliff, the rest unlocks every second over ${fmtDuration(sale.vestingDuration)}.`
          : `, then the rest unlocks every second over ${fmtDuration(sale.vestingDuration)}.`),
    },
    sale.fundsMode === 1
      ? {
          q: "What if the soft cap is not reached?",
          a: `Funds stay locked in the contract until ${fmtUsd(sale.softCap)} is raised. If the presale ends below that, every buyer gets their payment back, in the currency they used, from the My tokens tab.`,
        }
      : {
          q: "Where do the funds go?",
          a: `Each payment goes straight to the project treasury (${shortAddress(sale.treasury)}). No refunds are planned.`,
        },
    {
      q: "Why does the price change?",
      a:
        (first && last
          ? `The presale has ${stages.length} tiers, from ${fmtPrice(first.price)} to ${fmtPrice(last.price)}. `
          : "") +
        "When a tier sells out, the price moves to the next one. If your purchase completes a tier, the remainder is filled at the next price, and the quote shows this before you sign.",
    },
    {
      q: "How does the referral program work?",
      a: `After your first purchase, your link appears in the Referral tab. Anyone who uses it for their first purchase gets ${fmtBps(sale.refereeBonusBps)} extra tokens, and you receive ${fmtBps(sale.referralBonusBps)} of the tokens they buy, on that purchase and every later one.`,
    },
    {
      q: "Are there purchase limits?",
      a: `Each purchase must be at least ${fmtUsd(sale.minPurchaseUsd)}, and a wallet cannot exceed ${fmtUsd(sale.maxPurchasePerWallet)} in total. The raise stops at ${fmtUsd(sale.hardCap)}.`,
    },
  ];

  return (
    <div className="divide-y divide-rule border-y border-rule">
      {items.map((item) => (
        <details key={item.q} className="group">
          <summary className="flex cursor-pointer items-center justify-between gap-6 py-5 text-left font-semibold hover:text-foil">
            <span className="text-lg">{item.q}</span>
            <svg viewBox="0 0 20 20" className="h-5 w-5 shrink-0 text-ink-2 transition-transform group-open:rotate-45" aria-hidden="true">
              <path d="M10 4v12M4 10h12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </summary>
          <p className="max-w-[68ch] pb-6 leading-relaxed text-ink-2">{item.a}</p>
        </details>
      ))}
    </div>
  );
}
