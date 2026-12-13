import {useEffect, useMemo, useRef, useState} from "react";
import {formatUnits, zeroAddress, type Address} from "viem";
import {presaleAbi, usdtAbi} from "../contracts/generated";
import {salePhase, usePresale, type Quote} from "../hooks/usePresale";
import {useReferrer} from "../hooks/useReferrer";
import {useTx} from "../hooks/useTx";
import {useWallet} from "../hooks/useWallet";
import {addresses, chain, NATIVE, publicClient} from "../lib/config";
import {explainError} from "../lib/errors";
import {fmtAmount, fmtBps, fmtPrice, fmtUsd, parseInput, shortAddress} from "../lib/format";

type Currency = "usdt" | "native";

const SLIPPAGE_OPTIONS = [50, 100, 200];
/** ETH gardé de côté pour les frais quand on clique sur « Max ». */
const GAS_RESERVE = 10n ** 16n;

export function openConnectDialog() {
  window.dispatchEvent(new Event("presale:connect"));
}

export function BuyPanel() {
  const {data, now} = usePresale();
  const {account, wrongNetwork, switchNetwork} = useWallet();
  const {send, busy} = useTx();
  const {referrer: candidate, clear: clearReferrer} = useReferrer();

  const [currency, setCurrency] = useState<Currency>("usdt");
  const [input, setInput] = useState("");
  const [slippageBps, setSlippageBps] = useState(100);
  const [quote, setQuote] = useState<Quote>();
  const [quoteError, setQuoteError] = useState<string>();
  const quoteSeq = useRef(0);

  const nativeDisabled = data ? data.sale.priceFeed === zeroAddress : true;
  const decimals = currency === "usdt" ? (data?.usdt.decimals ?? 6) : 18;
  const unit = currency === "usdt" ? (data?.usdt.symbol ?? "USDT") : chain.nativeCurrency.symbol;
  const amount = useMemo(() => parseInput(input, decimals), [input, decimals]);
  const paymentToken: Address = currency === "usdt" ? addresses.usdt : NATIVE;

  // Devis exact du contrat (bonus, parrainage, chevauchement de paliers), recalculé à chaque bloc.
  useEffect(() => {
    if (!data || !amount || amount === 0n) {
      setQuote(undefined);
      setQuoteError(undefined);
      return;
    }
    const seq = ++quoteSeq.current;
    const timer = window.setTimeout(async () => {
      try {
        const q = await publicClient.readContract({
          address: addresses.presale,
          abi: presaleAbi,
          functionName: "previewPurchase",
          args: [account ?? zeroAddress, paymentToken, amount, candidate ?? zeroAddress],
        });
        if (seq === quoteSeq.current) {
          setQuote(q);
          setQuoteError(undefined);
        }
      } catch (e) {
        if (seq === quoteSeq.current) {
          setQuote(undefined);
          setQuoteError(explainError(e));
        }
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [data?.blockNumber, amount, paymentToken, account, candidate]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data) return <aside className="h-[34rem] animate-pulse rounded-2xl border border-rule bg-sheet" aria-busy="true" />;

  const {sale, stages, token, user, ethUsd} = data;
  const phase = salePhase(sale, stages, now);
  const currentStage = stages[Number(sale.currentStage)];
  const usd =
    amount === null ? 0n : currency === "usdt" ? amount * 10n ** BigInt(18 - decimals) : (quote?.usdAmount ?? 0n);
  const balance = currency === "usdt" ? (user?.usdtBalance ?? 0n) : (user?.ethBalance ?? 0n);
  const contributed = user?.info.contributedUsd ?? 0n;
  const walletRoom = sale.maxPurchasePerWallet > contributed ? sale.maxPurchasePerWallet - contributed : 0n;
  const needsApproval = currency === "usdt" && amount !== null && amount > 0n && (user?.usdtAllowance ?? 0n) < amount;

  // Première raison qui empêche l'achat, formulée pour l'acheteur.
  let blocker: string | undefined;
  if (phase === "upcoming") blocker = "The presale has not started yet.";
  else if (phase === "paused") blocker = "Purchases are paused for now.";
  else if (phase === "ended" || phase === "soldout") blocker = "The presale has ended.";
  else if (phase === "unconfigured") blocker = "The presale is not configured yet.";
  else if (currency === "native" && nativeDisabled) blocker = "ETH payments are not enabled.";
  else if (currency === "native" && ethUsd === null) blocker = "The ETH price is unavailable: pay with USDT.";
  else if (input !== "" && amount === null) blocker = "This amount is not valid.";
  else if (amount !== null && amount > 0n) {
    if (usd > 0n && usd < sale.minPurchaseUsd) blocker = `The minimum purchase is ${fmtUsd(sale.minPurchaseUsd)}.`;
    else if (usd > walletRoom)
      blocker =
        contributed > 0n
          ? `You can still buy up to ${fmtUsd(walletRoom)} (limit of ${fmtUsd(sale.maxPurchasePerWallet)} per wallet).`
          : `The limit is ${fmtUsd(sale.maxPurchasePerWallet)} per wallet.`;
    else if (sale.totalRaisedUsd + usd > sale.hardCap)
      blocker = `Only ${fmtUsd(sale.hardCap - sale.totalRaisedUsd)} left before the hard cap.`;
    else if (account && amount > balance) blocker = `Insufficient balance: you have ${fmtAmount(balance, decimals)} ${unit}.`;
    else if (quote && quote.unfilledUsd > 0n)
      blocker = `Not enough tokens left: reduce your purchase by ${fmtUsd(quote.unfilledUsd)}.`;
    else if (quoteError) blocker = quoteError;
  }

  const fillMax = () => {
    if (currency === "usdt") {
      const roomInCoin = walletRoom / 10n ** BigInt(18 - decimals);
      const max = balance < roomInCoin ? balance : roomInCoin;
      setInput(formatUnits(max, decimals));
    } else if (ethUsd) {
      const spendable = balance > GAS_RESERVE ? balance - GAS_RESERVE : 0n;
      const roomInEth = (walletRoom * 10n ** 18n) / ethUsd;
      const max = spendable < roomInEth ? spendable : roomInEth;
      setInput(Number(formatUnits(max, 18)).toFixed(6).replace(/\.?0+$/, ""));
    }
  };

  const approve = async () => {
    if (!amount || !user) return;
    // USDT (Ethereum) refuse de passer d'une autorisation non nulle à une autre : on remet d'abord à zéro.
    if (user.usdtAllowance > 0n) {
      const ok = await send(
        "approve",
        {address: addresses.usdt, abi: usdtAbi, functionName: "approve", args: [addresses.presale, 0n]},
        {pending: "Resetting the allowance", success: "Allowance reset"},
      );
      if (!ok) return;
    }
    await send(
      "approve",
      {address: addresses.usdt, abi: usdtAbi, functionName: "approve", args: [addresses.presale, amount]},
      {pending: `Approving ${fmtAmount(amount, decimals)} ${unit}`, success: `${unit} approved`},
    );
  };

  const buy = async () => {
    if (!amount || !quote) return;
    const minOut = (quote.buyerTokens * BigInt(10_000 - slippageBps)) / 10_000n;
    const ref = candidate ?? zeroAddress;
    const tokens = `${fmtAmount(quote.buyerTokens, token.decimals)} ${token.symbol}`;
    const labels = {pending: `Buying ${tokens}`, success: `Purchase confirmed: ${tokens} added to your allocation`};
    const ok =
      currency === "usdt"
        ? await send(
            "buy",
            {
              address: addresses.presale,
              abi: presaleAbi,
              functionName: "buyWithStablecoin",
              args: [addresses.usdt, amount, ref, minOut],
            },
            labels,
          )
        : await send(
            "buy",
            {address: addresses.presale, abi: presaleAbi, functionName: "buyWithNative", args: [ref, minOut], value: amount},
            labels,
          );
    if (ok) setInput("");
  };

  const ready = !blocker && amount !== null && amount > 0n && quote !== undefined;
  const referrerApplied = quote && quote.referrer !== zeroAddress;
  const referrerRejected = candidate && quote && !referrerApplied && !user?.info.referrer;

  return (
    <aside
      className="relative rounded-2xl border border-rule bg-sheet p-5 shadow-[0_30px_80px_-40px_rgb(114_76_232/0.45)] sm:p-6"
      aria-labelledby="buy-heading"
    >
      <div className="flex items-start justify-between gap-3">
        <h2 id="buy-heading" className="semiwide text-xl font-bold">
          Buy {token.symbol}
        </h2>
        {currentStage && (
          <span className="num shrink-0 rounded-full bg-foil/10 px-2.5 py-1 text-sm font-semibold text-foil">
            {fmtPrice(currentStage.price)} per {token.symbol}
          </span>
        )}
      </div>

      <div className="mt-5" role="radiogroup" aria-label="Payment method">
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-paper p-1">
          {(["usdt", "native"] as const).map((c) => (
            <button
              key={c}
              role="radio"
              aria-checked={currency === c}
              onClick={() => {
                setCurrency(c);
                setInput("");
              }}
              className={`rounded-md px-3 py-2 text-sm font-semibold transition-colors ${
                currency === c ? "bg-sheet text-ink shadow-sm ring-1 ring-rule" : "text-ink-2 hover:text-ink"
              }`}
            >
              {c === "usdt" ? `Pay with ${data.usdt.symbol}` : `Pay with ${chain.nativeCurrency.symbol}`}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-5">
        <div className="mb-1.5 flex items-baseline justify-between gap-2">
          <label htmlFor="amount" className="text-sm font-medium text-ink-2">
            Amount
          </label>
          {account && (
            <span className="num text-sm text-ink-2">
              Balance: {fmtAmount(balance, decimals, {digits: 4})} {unit}
            </span>
          )}
        </div>
        <div className="flex items-center rounded-md border border-rule bg-paper/50 focus-within:border-note">
          <input
            id="amount"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            className="num min-w-0 flex-1 bg-transparent px-3 py-3 text-2xl font-bold focus:outline-none"
            aria-describedby="amount-help"
          />
          <span className="pr-2 font-semibold text-ink-2">{unit}</span>
          {account && (
            <button className="mr-2 rounded px-2 py-1 text-sm font-semibold text-note hover:bg-sheet" onClick={fillMax}>
              Max
            </button>
          )}
        </div>
        <p id="amount-help" className="num mt-1.5 text-sm text-ink-2">
          Minimum {fmtUsd(sale.minPurchaseUsd)}, maximum {fmtUsd(sale.maxPurchasePerWallet)} per wallet.
          {currency === "native" && ethUsd !== null && ethUsd > 0n && <span className="block">1 {unit} is worth about {fmtUsd(ethUsd)}.</span>}
        </p>
      </div>

      <div className="mt-6 border-t border-rule pt-5" aria-live="polite">
        <p className="text-sm text-ink-2">You receive</p>
        <p className="num mt-1 text-3xl font-extrabold">
          {quote && quote.buyerTokens > 0n ? fmtAmount(quote.buyerTokens, token.decimals) : "0"}{" "}
          <span className="text-lg font-bold text-ink-2">{token.symbol}</span>
        </p>
        {quote && quote.buyerTokens > 0n && (
          <dl className="num mt-3 space-y-1 text-sm">
            <Row label="Tokens bought" value={fmtAmount(quote.baseTokens, token.decimals)} />
            {quote.stageBonusTokens > 0n && (
              <Row
                label={`Tier bonus (${fmtBps(stages[Number(quote.startStage)]?.bonusBps ?? 0)})`}
                value={`+${fmtAmount(quote.stageBonusTokens, token.decimals)}`}
              />
            )}
            {quote.referralBonusTokens > 0n && (
              <Row
                label={`Referral bonus (${fmtBps(sale.refereeBonusBps)})`}
                value={`+${fmtAmount(quote.referralBonusTokens, token.decimals)}`}
              />
            )}
            <Row
              label="Average price"
              value={fmtPrice((quote.usdAmount * 10n ** BigInt(token.decimals)) / quote.buyerTokens)}
            />
            {quote.endStage > quote.startStage && (
              <p className="pt-1 text-foil">
                Your purchase completes tier {Number(quote.startStage) + 1}: part of it is filled at the next tier's
                price.
              </p>
            )}
          </dl>
        )}
      </div>

      {candidate && (
        <div className="mt-4 rounded-md bg-paper px-3 py-2 text-sm">
          {referrerApplied ? (
            <p>
              Referrer: <span className="num font-semibold">{shortAddress(quote!.referrer)}</span>,{" "}
              {fmtBps(sale.refereeBonusBps)} bonus included.
            </p>
          ) : referrerRejected ? (
            <p className="text-ink-2">
              The referral link from {shortAddress(candidate)} does not apply: the referrer must have bought already,
              and only your first purchase can be referred.
            </p>
          ) : (
            <p className="text-ink-2">Referral link from {shortAddress(candidate)}.</p>
          )}
          <button className="mt-1 text-sm font-semibold text-note underline-offset-2 hover:underline" onClick={clearReferrer}>
            Remove referrer
          </button>
        </div>
      )}

      {blocker && (
        <p className="mt-4 text-sm font-medium text-danger" role="alert">
          {blocker}
        </p>
      )}

      <div className="mt-5">
        {!account ? (
          <button className="btn-primary w-full py-3" onClick={openConnectDialog}>
            Connect wallet
          </button>
        ) : wrongNetwork ? (
          <button className="btn-danger w-full py-3" onClick={() => void switchNetwork()}>
            Switch network
          </button>
        ) : needsApproval && !blocker ? (
          <button className="btn-primary w-full py-3" disabled={busy !== undefined} onClick={() => void approve()}>
            {busy === "approve" ? "Approving…" : `Approve ${fmtAmount(amount!, decimals)} ${unit}`}
          </button>
        ) : (
          <button className="btn-primary w-full py-3" disabled={!ready || busy !== undefined} onClick={() => void buy()}>
            {busy === "buy" ? "Buying…" : `Buy ${token.symbol}`}
          </button>
        )}
        {needsApproval && !blocker && (
          <p className="mt-2 text-sm text-ink-2">
            Step 1 of 2: allow the presale to collect this amount, then confirm the purchase.
          </p>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 text-sm text-ink-2">
        <span id="slippage-label">Price tolerance</span>
        <div className="flex gap-1" role="radiogroup" aria-labelledby="slippage-label">
          {SLIPPAGE_OPTIONS.map((bps) => (
            <button
              key={bps}
              role="radio"
              aria-checked={slippageBps === bps}
              onClick={() => setSlippageBps(bps)}
              className={`num rounded px-2 py-0.5 ${slippageBps === bps ? "bg-ink text-sheet" : "hover:bg-paper"}`}
            >
              {fmtBps(bps)}
            </button>
          ))}
        </div>
      </div>
      <p className="mt-1 text-xs text-ink-2">
        The purchase is cancelled if you would receive less than quoted (new tier or ETH price change).
      </p>
    </aside>
  );
}

function Row({label, value}: {label: string; value: string}) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-ink-2">{label}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  );
}
