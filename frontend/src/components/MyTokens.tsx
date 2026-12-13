import {presaleAbi} from "../contracts/generated";
import {usePresale} from "../hooks/usePresale";
import {useTx} from "../hooks/useTx";
import {useWallet} from "../hooks/useWallet";
import {addresses, chain, NATIVE} from "../lib/config";
import {fmtAmount, fmtBps, fmtCountdown, fmtDate, fmtDuration, fmtUsd} from "../lib/format";
import {openConnectDialog} from "./BuyPanel";
import {VestingChart} from "./VestingChart";

export function MyTokens() {
  const {data, now} = usePresale();
  const {account} = useWallet();
  const {send, busy} = useTx();

  if (!data) return null;
  const {sale, token, user} = data;

  if (!account || !user) {
    return (
      <Empty>
        <p>Connectez votre wallet pour voir vos jetons, leur calendrier de déblocage et les réclamer.</p>
        <button className="btn-primary mt-4" onClick={openConnectDialog}>
          Connecter un wallet
        </button>
      </Empty>
    );
  }

  const {info} = user;
  const claimStart = Number(sale.claimStartTime);
  const claimOpen = claimStart > 0 && now >= claimStart;
  const d = token.decimals;

  if (info.purchasedTokens === 0n && !sale.refundsEnabled) {
    return (
      <Empty>
        <p>
          Vous n'avez pas encore de {token.symbol}. Vos achats apparaîtront ici avec leur calendrier de déblocage.
        </p>
      </Empty>
    );
  }

  const claim = () =>
    send(
      "claim",
      {address: addresses.presale, abi: presaleAbi, functionName: "claim"},
      {
        pending: `Réclamation de ${fmtAmount(info.claimableTokens, d)} ${token.symbol}`,
        success: `${fmtAmount(info.claimableTokens, d)} ${token.symbol} envoyés dans votre wallet`,
      },
    );

  const refund = (currency: "usdt" | "native", amount: bigint) => {
    const label =
      currency === "usdt"
        ? `${fmtAmount(amount, data.usdt.decimals)} ${data.usdt.symbol}`
        : `${fmtAmount(amount, 18, {digits: 4})} ${chain.nativeCurrency.symbol}`;
    return send(
      `refund-${currency}`,
      {
        address: addresses.presale,
        abi: presaleAbi,
        functionName: "refund",
        args: [currency === "usdt" ? addresses.usdt : NATIVE],
      },
      {pending: `Remboursement de ${label}`, success: `${label} remboursés`},
    );
  };

  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_1.2fr]">
      <div>
        <dl className="divide-y divide-rule border-y border-rule">
          <Stat label="Jetons dus" value={`${fmtAmount(info.purchasedTokens, d)} ${token.symbol}`} strong />
          {!sale.refundsEnabled && <Stat label="Débloqués à ce jour" value={fmtAmount(info.vestedTokens, d)} />}
          <Stat label="Déjà réclamés" value={fmtAmount(info.claimedTokens, d)} />
          <Stat label="Dans votre wallet" value={fmtAmount(user.tokenBalance, d)} />
          <Stat label="Montant investi" value={fmtUsd(info.contributedUsd)} />
          {info.referralRewards > 0n && (
            <Stat label="Dont récompenses de parrainage" value={fmtAmount(info.referralRewards, d)} />
          )}
        </dl>

        {sale.refundsEnabled ? (
          <div className="mt-6 rounded-lg border border-danger/40 p-4">
            <h3 className="font-semibold text-danger">L'objectif minimal n'a pas été atteint</h3>
            <p className="mt-1 text-sm text-ink-2">
              La prévente s'est terminée avec {fmtUsd(sale.totalRaisedUsd)} collectés sur {fmtUsd(sale.softCap)}{" "}
              nécessaires. Récupérez votre paiement dans chaque devise utilisée. Le remboursement annule vos jetons.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {user.paidUsdt > 0n && (
                <button className="btn-danger" disabled={busy !== undefined} onClick={() => void refund("usdt", user.paidUsdt)}>
                  Rembourser {fmtAmount(user.paidUsdt, data.usdt.decimals)} {data.usdt.symbol}
                </button>
              )}
              {user.paidNative > 0n && (
                <button className="btn-danger" disabled={busy !== undefined} onClick={() => void refund("native", user.paidNative)}>
                  Rembourser {fmtAmount(user.paidNative, 18, {digits: 4})} {chain.nativeCurrency.symbol}
                </button>
              )}
              {user.paidUsdt === 0n && user.paidNative === 0n && (
                <p className="text-sm text-ink-2">Aucun paiement à rembourser sur ce wallet.</p>
              )}
            </div>
          </div>
        ) : (
          <div className="mt-6">
            <p className="text-sm text-ink-2">Réclamable maintenant</p>
            <p className="wide mt-1 text-3xl font-extrabold">
              {fmtAmount(info.claimableTokens, d)} <span className="text-lg text-ink-2">{token.symbol}</span>
            </p>
            <button
              className="btn-primary mt-4"
              disabled={!claimOpen || info.claimableTokens === 0n || busy !== undefined}
              onClick={() => void claim()}
            >
              {busy === "claim" ? "Réclamation en cours…" : `Réclamer mes ${token.symbol}`}
            </button>
            <p className="mt-2 text-sm text-ink-2">
              {claimStart === 0
                ? "La date de réclamation n'est pas encore fixée."
                : !claimOpen
                  ? `Les réclamations ouvrent le ${fmtDate(claimStart)}, dans ${fmtCountdown(claimStart - now)}.`
                  : info.claimableTokens === 0n
                    ? "Tout ce qui est débloqué a été réclamé. La suite se débloque progressivement."
                    : "Les jetons partent directement vers ce wallet."}
            </p>
          </div>
        )}
      </div>

      {sale.refundsEnabled ? (
        <div>
          <h3 className="font-semibold">Pas de distribution de jetons</h3>
          <p className="mt-1 max-w-[60ch] text-sm text-ink-2">
            Comme l'objectif minimal n'est pas atteint, les {token.symbol} ne seront pas distribués : chaque acheteur
            récupère ce qu'il a payé, dans la devise utilisée.
          </p>
        </div>
      ) : (
      <div>
        <h3 className="font-semibold">Calendrier de déblocage</h3>
        <p className="mt-1 max-w-[60ch] text-sm text-ink-2">
          {fmtBps(sale.tgeUnlockBps)} au lancement du jeton, puis une pause de {fmtDuration(sale.cliffDuration)}, puis
          le reste se débloque chaque seconde pendant {fmtDuration(sale.vestingDuration)}.
        </p>
        <VestingChart
          total={info.purchasedTokens}
          decimals={d}
          symbol={token.symbol}
          claimStart={claimStart}
          tgeBps={sale.tgeUnlockBps}
          cliff={Number(sale.cliffDuration)}
          duration={Number(sale.vestingDuration)}
          now={now}
        />
      </div>
      )}
    </div>
  );
}

function Stat({label, value, strong}: {label: string; value: string; strong?: boolean}) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <dt className="text-ink-2">{label}</dt>
      <dd className={`num text-right ${strong ? "wide text-lg font-extrabold" : "font-semibold"}`}>{value}</dd>
    </div>
  );
}

export function Empty({children}: {children: React.ReactNode}) {
  return <div className="max-w-[56ch] rounded-lg border border-dashed border-rule px-5 py-6 text-ink-2">{children}</div>;
}
