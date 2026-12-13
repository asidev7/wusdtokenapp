import {usePresale} from "../hooks/usePresale";
import {chain} from "../lib/config";
import {fmtShortDate, fmtUsd} from "../lib/format";

/** Le parcours d'achat, dans l'ordre où l'acheteur le vit. */
export function HowToBuy() {
  const {data} = usePresale();
  if (!data) return null;

  const {sale, usdt, token} = data;
  const native = chain.nativeCurrency.symbol;
  const claim = Number(sale.claimStartTime);

  const steps = [
    {
      title: "Connect a wallet",
      text: "MetaMask, Rabby or any other compatible wallet.",
    },
    {
      title: "Choose an amount",
      text: `In ${usdt.symbol} or ${native}, from ${fmtUsd(sale.minPurchaseUsd)} to ${fmtUsd(sale.maxPurchasePerWallet)} per wallet. The quote shows your ${token.symbol} and bonus before you sign anything.`,
    },
    {
      title: "Confirm the purchase",
      text: `With ${usdt.symbol}, first allow the presale to collect the amount, then confirm. With ${native}, a single signature is enough.`,
    },
    {
      title: "Claim your tokens",
      text:
        claim > 0
          ? `From ${fmtShortDate(claim)}, in the My tokens tab, following the vesting schedule.`
          : "After the token launch, in the My tokens tab, following the vesting schedule.",
    },
  ];

  return (
    <ol className="grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
      {steps.map((s, i) => (
        <li key={s.title} className="rounded-2xl border border-rule bg-sheet p-5">
          <span className="mono-label inline-flex h-8 w-8 items-center justify-center rounded-lg bg-note/15 text-sm text-foil" aria-hidden="true">
            {String(i + 1).padStart(2, "0")}
          </span>
          <h3 className="mt-4 font-display text-xl">{s.title}</h3>
          <p className="mt-2 max-w-[40ch] leading-relaxed text-ink-2">{s.text}</p>
        </li>
      ))}
    </ol>
  );
}
