import {useEffect, useState} from "react";
import {getAbiItem, type Address} from "viem";
import {deployment, presaleAbi} from "../contracts/generated";
import {usePresale} from "../hooks/usePresale";
import {useWallet} from "../hooks/useWallet";
import {addresses, chain, NATIVE, publicClient} from "../lib/config";
import {fmtAmount, fmtDate, fmtUsd, shortAddress} from "../lib/format";
import {Empty} from "./MyTokens";

type Purchase = {
  key: string;
  buyer: Address;
  paymentToken: Address;
  amountPaid: bigint;
  usdAmount: bigint;
  tokens: bigint;
  stage: bigint;
  timestamp: number;
};

const event = getAbiItem({abi: presaleAbi, name: "TokensPurchased"});

export function Activity() {
  const {data} = usePresale();
  const {account} = useWallet();
  const [rows, setRows] = useState<Purchase[]>();
  const [mine, setMine] = useState(false);
  const blockNumber = data?.blockNumber;

  useEffect(() => {
    if (blockNumber === undefined) return;
    let cancelled = false;
    (async () => {
      const logs = await publicClient.getLogs({
        address: addresses.presale,
        event,
        fromBlock: BigInt(deployment.deployBlock),
        toBlock: blockNumber,
      });
      const recent = logs.slice(-50).reverse();
      const blocks = new Map<bigint, number>();
      await Promise.all(
        [...new Set(recent.map((l) => l.blockNumber!))].map(async (n) => {
          const b = await publicClient.getBlock({blockNumber: n});
          blocks.set(n, Number(b.timestamp));
        }),
      );
      if (cancelled) return;
      setRows(
        recent.map((l) => ({
          key: `${l.transactionHash}-${l.logIndex}`,
          buyer: l.args.buyer!,
          paymentToken: l.args.paymentToken!,
          amountPaid: l.args.amountPaid!,
          usdAmount: l.args.usdAmount!,
          tokens: l.args.tokensBought!,
          stage: l.args.stage!,
          timestamp: blocks.get(l.blockNumber!) ?? 0,
        })),
      );
    })().catch(() => !cancelled && setRows([]));
    return () => {
      cancelled = true;
    };
  }, [blockNumber]);

  if (!data) return null;
  if (rows === undefined) return <p className="text-ink-2">Chargement des achats…</p>;

  const visible = mine && account ? rows.filter((r) => r.buyer.toLowerCase() === account.toLowerCase()) : rows;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-ink-2">Les 50 derniers achats, lus directement sur la chaîne.</p>
        {account && (
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium">
            <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} className="h-4 w-4 accent-[rgb(var(--note))]" />
            Mes achats uniquement
          </label>
        )}
      </div>

      {visible.length === 0 ? (
        <Empty>
          <p>{mine ? "Vous n'avez encore rien acheté." : "Aucun achat pour le moment. Le premier pourrait être le vôtre."}</p>
        </Empty>
      ) : (
        <div className="overflow-x-auto">
          <table className="num w-full min-w-[40rem] text-left text-sm">
            <thead>
              <tr className="border-b-2 border-ink text-ink-2">
                <th scope="col" className="py-2 pr-4 font-medium">Date</th>
                <th scope="col" className="py-2 pr-4 font-medium">Acheteur</th>
                <th scope="col" className="py-2 pr-4 font-medium">Paiement</th>
                <th scope="col" className="py-2 pr-4 text-right font-medium">Valeur</th>
                <th scope="col" className="py-2 pr-4 text-right font-medium">{data.token.symbol} reçus</th>
                <th scope="col" className="py-2 text-right font-medium">Palier</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => {
                const isMe = account && r.buyer.toLowerCase() === account.toLowerCase();
                const native = r.paymentToken === NATIVE;
                return (
                  <tr key={r.key} className="border-b border-rule">
                    <td className="py-2.5 pr-4 text-ink-2">{fmtDate(r.timestamp)}</td>
                    <td className="py-2.5 pr-4">
                      {shortAddress(r.buyer)}
                      {isMe && <span className="ml-2 rounded bg-foil/15 px-1.5 py-0.5 text-xs font-semibold text-foil">vous</span>}
                    </td>
                    <td className="py-2.5 pr-4">
                      {native
                        ? `${fmtAmount(r.amountPaid, 18, {digits: 4})} ${chain.nativeCurrency.symbol}`
                        : `${fmtAmount(r.amountPaid, data.usdt.decimals)} ${data.usdt.symbol}`}
                    </td>
                    <td className="py-2.5 pr-4 text-right">{fmtUsd(r.usdAmount)}</td>
                    <td className="py-2.5 pr-4 text-right font-semibold">{fmtAmount(r.tokens, data.token.decimals)}</td>
                    <td className="py-2.5 text-right">{Number(r.stage) + 1}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
