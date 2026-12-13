import {usePresale} from "../hooks/usePresale";
import {chain, isDemoChain, isLocalChain} from "../lib/config";
import {fmtBps, fmtDuration, fmtPrice, fmtShortDate, fmtUsd, shortAddress} from "../lib/format";

/** Questions fréquentes, dont les réponses reprennent les paramètres réels du contrat. */
export function Faq() {
  const {data} = usePresale();
  if (!data) return null;

  const {sale, stages, token, usdt} = data;
  const claim = Number(sale.claimStartTime);
  const cliff = Number(sale.cliffDuration);
  const first = stages[0];
  const last = stages[stages.length - 1];

  const items: {q: string; a: string}[] = [
    {
      q: "Quand vais-je recevoir mes jetons ?",
      a:
        `Vos ${token.symbol} sont réservés dans le contrat dès l'achat. ` +
        (claim > 0 ? `À partir du ${fmtShortDate(claim)}, ` : "Au lancement du jeton, ") +
        `${fmtBps(sale.tgeUnlockBps)} sont réclamables` +
        (cliff > 0
          ? ` ; après ${fmtDuration(cliff)} de pause, le reste se débloque chaque seconde pendant ${fmtDuration(sale.vestingDuration)}.`
          : `, puis le reste se débloque chaque seconde pendant ${fmtDuration(sale.vestingDuration)}.`),
    },
    sale.fundsMode === 1
      ? {
          q: "Et si l'objectif minimal n'est pas atteint ?",
          a: `Les fonds restent bloqués dans le contrat tant que ${fmtUsd(sale.softCap)} ne sont pas collectés. Si la prévente se termine en dessous, chaque acheteur récupère son paiement, dans la devise utilisée, depuis l'onglet Mes jetons.`,
        }
      : {
          q: "Où vont les fonds ?",
          a: `Chaque paiement part directement vers la trésorerie du projet (${shortAddress(sale.treasury)}). Aucun remboursement n'est prévu.`,
        },
    {
      q: "Pourquoi le prix change-t-il ?",
      a:
        (first && last
          ? `La prévente compte ${stages.length} paliers, de ${fmtPrice(first.price)} à ${fmtPrice(last.price)}. `
          : "") +
        "Quand les jetons d'un palier sont vendus, le prix passe au suivant. Si votre achat termine un palier, la partie restante est servie au prix suivant : le devis l'indique avant que vous signiez.",
    },
    {
      q: "Comment fonctionne le parrainage ?",
      a: `Après un premier achat, votre lien apparaît dans l'onglet Parrainage. La personne qui l'utilise pour son premier achat reçoit ${fmtBps(sale.refereeBonusBps)} de jetons en plus, et vous ${fmtBps(sale.referralBonusBps)} des jetons qu'elle achète, sur cet achat comme sur les suivants.`,
    },
    {
      q: "Y a-t-il des limites d'achat ?",
      a: `Chaque achat doit atteindre ${fmtUsd(sale.minPurchaseUsd)}, et un wallet ne peut pas dépasser ${fmtUsd(sale.maxPurchasePerWallet)} au total. La collecte s'arrête à ${fmtUsd(sale.hardCap)}.`,
    },
  ];

  if (isLocalChain) {
    items.push({
      q: "Ces fonds sont-ils réels ?",
      a:
        `Non. Cette version tourne sur un réseau de test : les ${usdt.symbol} et les ${chain.nativeCurrency.symbol} n'ont aucune valeur et s'obtiennent dans l'onglet Outils de test.` +
        (isDemoChain ? " Le réseau est partagé entre tous les visiteurs et repart de zéro chaque nuit." : ""),
    });
  }

  return (
    <div className="divide-y divide-rule border-y border-rule">
      {items.map((item) => (
        <details key={item.q} className="group">
          <summary className="flex cursor-pointer items-center justify-between gap-6 py-5 text-left font-semibold hover:text-note">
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
