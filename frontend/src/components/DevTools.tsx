import {useState} from "react";
import {createWalletClient, http, parseEther} from "viem";
import {privateKeyToAccount} from "viem/accounts";
import {priceFeedAbi, usdtAbi} from "../contracts/generated";
import {usePresale} from "../hooks/usePresale";
import {useTx} from "../hooks/useTx";
import {useWallet} from "../hooks/useWallet";
import {addresses, chain, isDemoChain, publicClient, RPC_URL, testClient, toolsAccountKey} from "../lib/config";
import {explainError} from "../lib/errors";
import {fmtCountdown, fmtDate, fmtUsd, parseInput} from "../lib/format";

const tools = createWalletClient({account: privateKeyToAccount(toolsAccountKey), chain, transport: http(RPC_URL)});

/** Relit le prix du faux oracle et le republie : son horodatage suit ainsi l'heure de la chaîne. */
async function touchOracle(newPrice?: bigint) {
  const answer =
    newPrice ?? (await publicClient.readContract({address: addresses.priceFeed, abi: priceFeedAbi, functionName: "answer"}));
  const hash = await tools.writeContract({address: addresses.priceFeed, abi: priceFeedAbi, functionName: "setAnswer", args: [answer]});
  await publicClient.waitForTransactionReceipt({hash});
}

/** Outils du réseau local : avancer le temps, obtenir des fonds de test, régler le faux oracle. */
export function DevTools() {
  const {data, now, refresh} = usePresale();
  const {account} = useWallet();
  const {send, busy, notify} = useTx();
  const [working, setWorking] = useState<string>();
  const [priceInput, setPriceInput] = useState("");

  if (!data) return null;
  const {sale, usdt, user} = data;
  const claim = Number(sale.claimStartTime);

  const run = async (key: string, action: () => Promise<void>, success: string) => {
    setWorking(key);
    try {
      await action();
      await refresh();
      notify({tone: "success", title: success});
    } catch (e) {
      notify({tone: "error", title: explainError(e)});
    } finally {
      setWorking(undefined);
    }
  };

  const travel = (seconds: number, label: string) =>
    run(
      `time-${label}`,
      async () => {
        if (seconds <= 0) throw new Error("Cette date est déjà passée sur la chaîne.");
        await testClient.increaseTime({seconds: Math.ceil(seconds)});
        await testClient.mine({blocks: 1});
        await touchOracle();
      },
      `Chaîne avancée : ${label}`,
    );

  const jumps: {label: string; seconds: number}[] = [
    {label: "+1 heure", seconds: 3600},
    {label: "+1 jour", seconds: 86_400},
    {label: "+7 jours", seconds: 7 * 86_400},
    {label: "+30 jours", seconds: 30 * 86_400},
  ];
  const milestones: {label: string; at: number}[] = [
    {label: "Ouverture", at: Number(sale.startTime)},
    {label: "Fin de la prévente", at: Number(sale.endTime)},
    {label: "Lancement (réclamation)", at: claim},
    {label: "Fin de la pause", at: claim + Number(sale.cliffDuration)},
    {label: "Tout débloqué", at: claim + Number(sale.cliffDuration) + Number(sale.vestingDuration)},
  ].filter((m) => m.at > now);

  const lastFaucet = Number(user?.lastFaucetAt ?? 0n);
  const faucetReadyAt = lastFaucet === 0 ? 0 : lastFaucet + 3600;
  const anyBusy = busy !== undefined || working !== undefined;

  return (
    <div className="space-y-10">
      <p className="max-w-[70ch] text-ink-2">
        {isDemoChain
          ? "Ces outils n'existent que sur le réseau de démonstration. Ils servent à parcourir tout le cycle de la prévente : achat, fin, réclamation et remboursement. Le réseau est partagé : ce que vous faites ici, tous les visiteurs le voient."
          : "Ces outils n'existent que sur le nœud Anvil local. Ils servent à parcourir tout le cycle de la prévente : achat, fin, réclamation et remboursement."}
      </p>

      <section className="border-t border-rule pt-5">
        <h3 className="semiwide text-lg font-bold">Heure de la chaîne</h3>
        <p className="num mt-1 text-ink-2">
          {fmtDate(now)}, bloc {data.blockNumber.toString()}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {jumps.map((j) => (
            <button key={j.label} className="btn-quiet num" disabled={anyBusy} onClick={() => void travel(j.seconds, j.label)}>
              {j.label}
            </button>
          ))}
        </div>
        {milestones.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {milestones.map((m) => (
              <button
                key={m.label}
                className="btn-quiet"
                disabled={anyBusy}
                onClick={() => void travel(m.at - now + 1, m.label)}
                title={`Dans ${fmtCountdown(m.at - now)}`}
              >
                Aller à : {m.label}
              </button>
            ))}
          </div>
        )}
        <p className="mt-3 text-sm text-ink-2">
          {isDemoChain
            ? "On ne peut qu'avancer dans le temps, et cela vaut pour tous les visiteurs. Le réseau repart de zéro chaque nuit."
            : "On ne peut qu'avancer dans le temps. Pour repartir de zéro, relancez Anvil et redéployez."}
        </p>
      </section>

      <section className="border-t border-rule pt-5">
        <h3 className="semiwide text-lg font-bold">Fonds de test</h3>
        {!account ? (
          <p className="mt-1 text-ink-2">Connectez un wallet pour recevoir des fonds de test.</p>
        ) : (
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              className="btn-quiet"
              disabled={anyBusy || faucetReadyAt > now}
              onClick={() =>
                void send("faucet", {address: addresses.usdt, abi: usdtAbi, functionName: "faucet"}, {pending: `Demande de 10 000 ${usdt.symbol}`, success: `10 000 ${usdt.symbol} de test reçus`})
              }
            >
              Recevoir 10 000 {usdt.symbol}
            </button>
            <button
              className="btn-quiet"
              disabled={anyBusy}
              onClick={() =>
                void run(
                  "eth",
                  async () => {
                    const balance = await publicClient.getBalance({address: account});
                    await testClient.setBalance({address: account, value: balance + parseEther("100")});
                  },
                  `100 ${chain.nativeCurrency.symbol} de test ajoutés`,
                )
              }
            >
              Recevoir 100 {chain.nativeCurrency.symbol}
            </button>
            {faucetReadyAt > now && (
              <p className="w-full text-sm text-ink-2">
                Robinet {usdt.symbol} de nouveau disponible dans {fmtCountdown(faucetReadyAt - now)}.
              </p>
            )}
          </div>
        )}
      </section>

      <section className="border-t border-rule pt-5">
        <h3 className="semiwide text-lg font-bold">Oracle {chain.nativeCurrency.symbol}/USD</h3>
        <p className="mt-1 text-ink-2">
          {data.ethUsd !== null
            ? `Cours actuel : ${fmtUsd(data.ethUsd)}.`
            : "Cours indisponible ou périmé : les achats en ETH sont refusés tant qu'il n'est pas actualisé."}
        </p>
        <form
          className="mt-4 flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const usd = parseInput(priceInput, 8);
            void run("oracle", () => touchOracle(usd ?? undefined), usd ? "Nouveau cours publié" : "Cours actualisé");
            setPriceInput("");
          }}
        >
          <div>
            <label htmlFor="oracle-price" className="label">
              Nouveau cours en dollars (vide = actualiser)
            </label>
            <input id="oracle-price" inputMode="decimal" className="field num w-48" placeholder="3000" value={priceInput} onChange={(e) => setPriceInput(e.target.value)} />
          </div>
          <button className="btn-quiet" disabled={anyBusy}>
            {priceInput ? "Publier ce cours" : "Actualiser le cours"}
          </button>
        </form>
      </section>
    </div>
  );
}
