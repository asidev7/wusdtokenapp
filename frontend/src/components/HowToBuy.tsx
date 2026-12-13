import {usePresale} from "../hooks/usePresale";
import {chain, isLocalChain} from "../lib/config";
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
      title: "Connectez un wallet",
      text: `MetaMask, Rabby ou un autre wallet compatible.${isLocalChain ? " Sur ce réseau de test, des comptes prêts à l'emploi sont aussi proposés." : ""}`,
    },
    {
      title: "Choisissez le montant",
      text: `En ${usdt.symbol} ou en ${native}, de ${fmtUsd(sale.minPurchaseUsd)} à ${fmtUsd(sale.maxPurchasePerWallet)} par wallet. Le devis affiche vos ${token.symbol} et le bonus avant toute signature.`,
    },
    {
      title: "Confirmez l'achat",
      text: `En ${usdt.symbol}, autorisez d'abord la prévente à prélever le montant, puis confirmez. En ${native}, une seule signature suffit.`,
    },
    {
      title: "Réclamez vos jetons",
      text:
        claim > 0
          ? `À partir du ${fmtShortDate(claim)}, depuis l'onglet Mes jetons, au rythme du calendrier de déblocage.`
          : "Après le lancement du jeton, depuis l'onglet Mes jetons, au rythme du calendrier de déblocage.",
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
