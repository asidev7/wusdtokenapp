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
        <Fact label="Funds mode" value={escrow ? "Escrow" : "Direct"} />
        <Fact label="Treasury" value={shortAddress(sale.treasury)} />
        <Fact label="Tokens on the contract" value={fmtAmount(sale.tokenBalance, token.decimals, {compact: true})} />
        <Fact label="Tokens owed to buyers" value={fmtAmount(reserved, token.decimals, {compact: true})} />
      </dl>
      {deficit > 0n && (
        <p className="rounded-md border border-danger/40 px-4 py-3 text-danger" role="alert">
          The contract is {fmtAmount(deficit, token.decimals)} {token.symbol} short of covering every claim. Deposit
          them before launch.
        </p>
      )}

      <Group title="Purchases" hint="Pausing only blocks purchases: claims and refunds stay available.">
        <div className="flex flex-wrap gap-2">
          {sale.paused ? (
            <button
              className="btn-primary"
              disabled={disabled}
              onClick={() => void send("unpause", {...presale, functionName: "unpause"}, {pending: "Resuming purchases", success: "Purchases resumed"})}
            >
              Resume purchases
            </button>
          ) : (
            <button
              className="btn-danger"
              disabled={disabled}
              onClick={() => void send("pause", {...presale, functionName: "pause"}, {pending: "Pausing", success: "Purchases paused"})}
            >
              Pause purchases
            </button>
          )}
          <button
            className="btn-quiet"
            disabled={disabled || sale.ended}
            onClick={() => {
              if (!window.confirm(`Close tier ${Number(sale.currentStage) + 1}? Its remaining tokens will no longer be sold.`)) return;
              void send("advance", {...presale, functionName: "advanceStage"}, {pending: "Moving to the next tier", success: "Next tier open"});
            }}
          >
            Close tier {Number(sale.currentStage) + 1}
          </button>
        </div>
      </Group>

      <Group title="Schedule" hint={`Opens on ${fmtDate(Number(sale.startTime))}. After opening, only the end date can change, and it cannot go past the claim date.`}>
        <div className="grid gap-6 sm:grid-cols-2">
          <DateForm
            id="end"
            label="Sale end"
            current={Number(sale.endTime)}
            value={endInput}
            onChange={setEndInput}
            disabled={disabled || phase === "ended" || phase === "soldout"}
            onSubmit={(ts) =>
              send("end", {...presale, functionName: "setSaleTimes", args: [sale.startTime, BigInt(ts)]}, {pending: "Setting a new end date", success: "End date updated"})
            }
          />
          <DateForm
            id="claim"
            label="Claim start"
            current={Number(sale.claimStartTime)}
            value={claimInput}
            onChange={setClaimInput}
            disabled={disabled || (sale.claimStartTime > 0n && now >= Number(sale.claimStartTime))}
            onSubmit={(ts) =>
              send("claim-date", {...presale, functionName: "setClaimStartTime", args: [BigInt(ts)]}, {pending: "Setting a new claim date", success: "Claim date updated"})
            }
          />
        </div>
      </Group>

      <Group title="Limits" hint="Amounts in dollars. The soft cap is locked since opening.">
        <form
          className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            const min = parseInput(minInput, 18) ?? sale.minPurchaseUsd;
            const max = parseInput(maxInput, 18) ?? sale.maxPurchasePerWallet;
            void send("limits", {...presale, functionName: "setPurchaseLimits", args: [min, max]}, {pending: "Setting new purchase limits", success: "Purchase limits updated"});
          }}
        >
          <Field id="min" label={`Minimum purchase (current: ${fmtUsd(sale.minPurchaseUsd)})`} value={minInput} onChange={setMinInput} />
          <Field id="max" label={`Maximum per wallet (current: ${fmtUsd(sale.maxPurchasePerWallet)})`} value={maxInput} onChange={setMaxInput} />
          <button className="btn-quiet" disabled={disabled || (!minInput && !maxInput)}>
            Save
          </button>
        </form>
        <form
          className="mt-4 grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            const hard = parseInput(hardInput, 18);
            if (hard === null) return;
            void send("caps", {...presale, functionName: "setCaps", args: [sale.softCap, hard]}, {pending: "Setting a new hard cap", success: "Hard cap updated"});
          }}
        >
          <Field id="hard" label={`Hard cap (current: ${fmtUsd(sale.hardCap)})`} value={hardInput} onChange={setHardInput} />
          <p className="text-sm text-ink-2 sm:pb-3">Soft cap: {fmtUsd(sale.softCap)}</p>
          <button className="btn-quiet" disabled={disabled || !hardInput}>
            Save
          </button>
        </form>
      </Group>

      {escrow && (
        <Group
          title="Escrowed funds"
          hint={
            sale.totalRaisedUsd >= sale.softCap
              ? "Soft cap reached: funds can be sent to the treasury."
              : `Withdrawal possible once ${fmtUsd(sale.softCap)} is raised. Below that, buyers are refunded at the end.`
          }
        >
          <div className="flex flex-wrap gap-2">
            <button
              className="btn-quiet"
              disabled={disabled || data.escrowUsdt === 0n || sale.totalRaisedUsd < sale.softCap}
              onClick={() =>
                void send("withdraw-usdt", {...presale, functionName: "withdrawRaisedFunds", args: [addresses.usdt]}, {pending: "Withdrawing USDT", success: "USDT sent to the treasury"})
              }
            >
              Send {fmtAmount(data.escrowUsdt, usdt.decimals)} {usdt.symbol} to the treasury
            </button>
            <button
              className="btn-quiet"
              disabled={disabled || data.escrowNative === 0n || sale.totalRaisedUsd < sale.softCap}
              onClick={() =>
                void send("withdraw-native", {...presale, functionName: "withdrawRaisedFunds", args: [NATIVE]}, {pending: "Withdrawing ETH", success: "ETH sent to the treasury"})
              }
            >
              Send {fmtAmount(data.escrowNative, 18, {digits: 4})} {chain.nativeCurrency.symbol} to the treasury
            </button>
          </div>
        </Group>
      )}

      <Group title="Unsold tokens" hint="Available after the presale ends. Tokens owed to buyers always stay on the contract.">
        <button
          className="btn-quiet"
          disabled={disabled || !sale.ended || unsold === 0n}
          onClick={() =>
            void send("unsold", {...presale, functionName: "withdrawUnsoldTokens", args: [account]}, {pending: "Withdrawing unsold tokens", success: "Unsold tokens withdrawn"})
          }
        >
          Withdraw {fmtAmount(unsold, token.decimals, {compact: true})} {token.symbol} to my wallet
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
      <input id={id} inputMode="decimal" className="field num" placeholder="New amount in $" value={value} onChange={(e) => onChange(e.target.value)} />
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
        {label} (current: {current ? fmtDate(current) : "not set"})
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
          Save
        </button>
      </div>
    </form>
  );
}
