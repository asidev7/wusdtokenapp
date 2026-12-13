import {useState, type ReactNode} from "react";
import {presaleAbi} from "../contracts/generated";
import {salePhase, usePresale} from "../hooks/usePresale";
import {useTx} from "../hooks/useTx";
import {useWallet} from "../hooks/useWallet";
import {addresses, chain, NATIVE} from "../lib/config";
import {fmtAmount, fmtDate, fmtUsd, fromDateTimeLocal, parseInput, shortAddress, toDateTimeLocal} from "../lib/format";

const presale = {address: addresses.presale, abi: presaleAbi} as const;

/** Actions réservées au propriétaire du contrat (multisig Safe en production). */
export function AdminPanel() {
  const {data, now} = usePresale();
  const {account} = useWallet();
  const {send, busy} = useTx();
  const [endInput, setEndInput] = useState("");
  const [claimInput, setClaimInput] = useState("");
  const [minInput, setMinInput] = useState("");
  const [maxInput, setMaxInput] = useState("");
  const [hardInput, setHardInput] = useState("");

  if (!data || !account) return null;
  const {sale, stages, token, usdt} = data;
  const phase = salePhase(sale, stages, now);
  const escrow = sale.fundsMode === 1;
  const reserved = sale.refundsEnabled ? 0n : sale.totalTokensSold - sale.totalTokensClaimed;
  const unsold = sale.tokenBalance > reserved ? sale.tokenBalance - reserved : 0n;
  const deficit = reserved > sale.tokenBalance ? reserved - sale.tokenBalance : 0n;
  const disabled = busy !== undefined;

  return (
    <div className="space-y-10">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
        <Fact label="Mode des fonds" value={escrow ? "Séquestre" : "Direct"} />
        <Fact label="Trésorerie" value={shortAddress(sale.treasury)} />
        <Fact label="Jetons sur le contrat" value={fmtAmount(sale.tokenBalance, token.decimals, {compact: true})} />
        <Fact label="Jetons dus aux acheteurs" value={fmtAmount(reserved, token.decimals, {compact: true})} />
      </dl>
      {deficit > 0n && (
        <p className="rounded-md border border-danger/40 px-4 py-3 text-danger" role="alert">
          Il manque {fmtAmount(deficit, token.decimals)} {token.symbol} sur le contrat pour honorer toutes les
          réclamations. Déposez-les avant le lancement.
        </p>
      )}

      <Group title="Achats" hint="La pause bloque uniquement les achats : réclamations et remboursements restent possibles.">
        <div className="flex flex-wrap gap-2">
          {sale.paused ? (
            <button
              className="btn-primary"
              disabled={disabled}
              onClick={() => void send("unpause", {...presale, functionName: "unpause"}, {pending: "Reprise des achats", success: "Achats repris"})}
            >
              Reprendre les achats
            </button>
          ) : (
            <button
              className="btn-danger"
              disabled={disabled}
              onClick={() => void send("pause", {...presale, functionName: "pause"}, {pending: "Mise en pause", success: "Achats mis en pause"})}
            >
              Mettre les achats en pause
            </button>
          )}
          <button
            className="btn-quiet"
            disabled={disabled || sale.ended}
            onClick={() => {
              if (!window.confirm(`Clore le palier ${Number(sale.currentStage) + 1} ? Les jetons restants de ce palier ne seront plus vendus.`)) return;
              void send("advance", {...presale, functionName: "advanceStage"}, {pending: "Passage au palier suivant", success: "Palier suivant ouvert"});
            }}
          >
            Clore le palier {Number(sale.currentStage) + 1}
          </button>
        </div>
      </Group>

      <Group title="Calendrier" hint={`Ouverture le ${fmtDate(Number(sale.startTime))}. Après l'ouverture, seule la date de fin peut changer, et elle ne peut pas dépasser la date de réclamation.`}>
        <div className="grid gap-6 sm:grid-cols-2">
          <DateForm
            id="end"
            label="Fin de la prévente"
            current={Number(sale.endTime)}
            value={endInput}
            onChange={setEndInput}
            disabled={disabled || phase === "ended" || phase === "soldout"}
            onSubmit={(ts) =>
              send("end", {...presale, functionName: "setSaleTimes", args: [sale.startTime, BigInt(ts)]}, {pending: "Nouvelle date de fin", success: "Date de fin modifiée"})
            }
          />
          <DateForm
            id="claim"
            label="Ouverture des réclamations"
            current={Number(sale.claimStartTime)}
            value={claimInput}
            onChange={setClaimInput}
            disabled={disabled || (sale.claimStartTime > 0n && now >= Number(sale.claimStartTime))}
            onSubmit={(ts) =>
              send("claim-date", {...presale, functionName: "setClaimStartTime", args: [BigInt(ts)]}, {pending: "Nouvelle date de réclamation", success: "Date de réclamation modifiée"})
            }
          />
        </div>
      </Group>

      <Group title="Limites" hint="Montants en dollars. L'objectif minimal est figé depuis l'ouverture.">
        <form
          className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            const min = parseInput(minInput, 18) ?? sale.minPurchaseUsd;
            const max = parseInput(maxInput, 18) ?? sale.maxPurchasePerWallet;
            void send("limits", {...presale, functionName: "setPurchaseLimits", args: [min, max]}, {pending: "Nouvelles limites d'achat", success: "Limites d'achat modifiées"});
          }}
        >
          <Field id="min" label={`Achat minimum (actuel : ${fmtUsd(sale.minPurchaseUsd)})`} value={minInput} onChange={setMinInput} />
          <Field id="max" label={`Maximum par wallet (actuel : ${fmtUsd(sale.maxPurchasePerWallet)})`} value={maxInput} onChange={setMaxInput} />
          <button className="btn-quiet" disabled={disabled || (!minInput && !maxInput)}>
            Enregistrer
          </button>
        </form>
        <form
          className="mt-4 grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            const hard = parseInput(hardInput, 18);
            if (hard === null) return;
            void send("caps", {...presale, functionName: "setCaps", args: [sale.softCap, hard]}, {pending: "Nouvel objectif maximal", success: "Objectif maximal modifié"});
          }}
        >
          <Field id="hard" label={`Objectif maximal (actuel : ${fmtUsd(sale.hardCap)})`} value={hardInput} onChange={setHardInput} />
          <p className="text-sm text-ink-2 sm:pb-3">Objectif minimal : {fmtUsd(sale.softCap)}</p>
          <button className="btn-quiet" disabled={disabled || !hardInput}>
            Enregistrer
          </button>
        </form>
      </Group>

      {escrow && (
        <Group
          title="Fonds en séquestre"
          hint={
            sale.totalRaisedUsd >= sale.softCap
              ? "Objectif minimal atteint : les fonds peuvent partir vers la trésorerie."
              : `Retrait possible une fois ${fmtUsd(sale.softCap)} collectés. En dessous, à la fin, les acheteurs sont remboursés.`
          }
        >
          <div className="flex flex-wrap gap-2">
            <button
              className="btn-quiet"
              disabled={disabled || data.escrowUsdt === 0n || sale.totalRaisedUsd < sale.softCap}
              onClick={() =>
                void send("withdraw-usdt", {...presale, functionName: "withdrawRaisedFunds", args: [addresses.usdt]}, {pending: "Retrait des USDT", success: "USDT envoyés à la trésorerie"})
              }
            >
              Envoyer {fmtAmount(data.escrowUsdt, usdt.decimals)} {usdt.symbol} à la trésorerie
            </button>
            <button
              className="btn-quiet"
              disabled={disabled || data.escrowNative === 0n || sale.totalRaisedUsd < sale.softCap}
              onClick={() =>
                void send("withdraw-native", {...presale, functionName: "withdrawRaisedFunds", args: [NATIVE]}, {pending: "Retrait des ETH", success: "ETH envoyés à la trésorerie"})
              }
            >
              Envoyer {fmtAmount(data.escrowNative, 18, {digits: 4})} {chain.nativeCurrency.symbol} à la trésorerie
            </button>
          </div>
        </Group>
      )}

      <Group title="Jetons invendus" hint="Disponible après la fin de la prévente. Les jetons dus aux acheteurs restent toujours sur le contrat.">
        <button
          className="btn-quiet"
          disabled={disabled || !sale.ended || unsold === 0n}
          onClick={() =>
            void send("unsold", {...presale, functionName: "withdrawUnsoldTokens", args: [account]}, {pending: "Retrait des jetons invendus", success: "Jetons invendus retirés"})
          }
        >
          Retirer {fmtAmount(unsold, token.decimals, {compact: true})} {token.symbol} vers mon wallet
        </button>
      </Group>
    </div>
  );
}

function Group({title, hint, children}: {title: string; hint?: string; children: ReactNode}) {
  return (
    <section className="border-t border-rule pt-5">
      <h3 className="semiwide text-lg font-bold">{title}</h3>
      {hint && <p className="mb-4 mt-1 max-w-[70ch] text-sm text-ink-2">{hint}</p>}
      {children}
    </section>
  );
}

function Fact({label, value}: {label: string; value: string}) {
  return (
    <div>
      <dt className="text-sm text-ink-2">{label}</dt>
      <dd className="num mt-0.5 font-semibold">{value}</dd>
    </div>
  );
}

function Field({id, label, value, onChange}: {id: string; label: string; value: string; onChange: (v: string) => void}) {
  return (
    <div>
      <label htmlFor={id} className="label">
        {label}
      </label>
      <input id={id} inputMode="decimal" className="field num" placeholder="Nouveau montant en $" value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

function DateForm(props: {
  id: string;
  label: string;
  current: number;
  value: string;
  onChange: (v: string) => void;
  disabled: boolean;
  onSubmit: (ts: number) => Promise<boolean>;
}) {
  const {id, label, current, value, onChange, disabled, onSubmit} = props;
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const ts = fromDateTimeLocal(value);
        if (ts !== null && (await onSubmit(ts))) onChange("");
      }}
    >
      <label htmlFor={id} className="label">
        {label} (actuelle : {current ? fmtDate(current) : "non fixée"})
      </label>
      <div className="flex gap-2">
        <input
          id={id}
          type="datetime-local"
          className="field num"
          value={value || (current ? toDateTimeLocal(current) : "")}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
        />
        <button className="btn-quiet shrink-0" disabled={disabled || !value}>
          Enregistrer
        </button>
      </div>
    </form>
  );
}
