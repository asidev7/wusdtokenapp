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
        <p>Connect your wallet to see your tokens, their vesting schedule, and claim them.</p>
        <button className="btn-primary mt-4" onClick={openConnectDialog}>
          Connect wallet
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
          You don't have any {token.symbol} yet. Your purchases will show up here with their vesting schedule.
        </p>
      </Empty>
    );
  }

  const claim = () =>
    send(
      "claim",
      {address: addresses.presale, abi: presaleAbi, functionName: "claim"},
      {
        pending: `Claiming ${fmtAmount(info.claimableTokens, d)} ${token.symbol}`,
        success: `${fmtAmount(info.claimableTokens, d)} ${token.symbol} sent to your wallet`,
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
      {pending: `Refunding ${label}`, success: `${label} refunded`},
    );
  };

  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_1.2fr]">
      <div>
        <dl className="divide-y divide-rule border-y border-rule">
          <Stat label="Tokens owed" value={`${fmtAmount(info.purchasedTokens, d)} ${token.symbol}`} strong />
          {!sale.refundsEnabled && <Stat label="Unlocked to date" value={fmtAmount(info.vestedTokens, d)} />}
          <Stat label="Already claimed" value={fmtAmount(info.claimedTokens, d)} />
          <Stat label="In your wallet" value={fmtAmount(user.tokenBalance, d)} />
          <Stat label="Amount contributed" value={fmtUsd(info.contributedUsd)} />
          {info.referralRewards > 0n && (
            <Stat label="Including referral rewards" value={fmtAmount(info.referralRewards, d)} />
          )}
        </dl>

        {sale.refundsEnabled ? (
          <div className="mt-6 rounded-lg border border-danger/40 p-4">
            <h3 className="font-semibold text-danger">The soft cap was not reached</h3>
            <p className="mt-1 text-sm text-ink-2">
              The presale ended with {fmtUsd(sale.totalRaisedUsd)} raised out of the {fmtUsd(sale.softCap)} needed.
              Get your payment back in each currency you used. A refund cancels your tokens.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {user.paidUsdt > 0n && (
                <button className="btn-danger" disabled={busy !== undefined} onClick={() => void refund("usdt", user.paidUsdt)}>
                  Refund {fmtAmount(user.paidUsdt, data.usdt.decimals)} {data.usdt.symbol}
                </button>
              )}
              {user.paidNative > 0n && (
                <button className="btn-danger" disabled={busy !== undefined} onClick={() => void refund("native", user.paidNative)}>
                  Refund {fmtAmount(user.paidNative, 18, {digits: 4})} {chain.nativeCurrency.symbol}
                </button>
              )}
              {user.paidUsdt === 0n && user.paidNative === 0n && (
                <p className="text-sm text-ink-2">No payment to refund on this wallet.</p>
              )}
            </div>
          </div>
        ) : (
          <div className="mt-6">
            <p className="text-sm text-ink-2">Claimable now</p>
            <p className="wide mt-1 text-3xl font-extrabold">
              {fmtAmount(info.claimableTokens, d)} <span className="text-lg text-ink-2">{token.symbol}</span>
            </p>
            <button
              className="btn-primary mt-4"
              disabled={!claimOpen || info.claimableTokens === 0n || busy !== undefined}
              onClick={() => void claim()}
            >
              {busy === "claim" ? "Claiming…" : `Claim my ${token.symbol}`}
            </button>
            <p className="mt-2 text-sm text-ink-2">
              {claimStart === 0
                ? "The claim date has not been set yet."
                : !claimOpen
                  ? `Claiming opens on ${fmtDate(claimStart)}, in ${fmtCountdown(claimStart - now)}.`
                  : info.claimableTokens === 0n
                    ? "Everything unlocked so far has been claimed. The rest unlocks gradually."
                    : "Tokens are sent straight to this wallet."}
            </p>
          </div>
        )}
      </div>

      {sale.refundsEnabled ? (
        <div>
          <h3 className="font-semibold">No token distribution</h3>
          <p className="mt-1 max-w-[60ch] text-sm text-ink-2">
            Since the soft cap was not reached, {token.symbol} will not be distributed: every buyer gets back what they
            paid, in the currency they used.
          </p>
        </div>
      ) : (
      <div>
        <h3 className="font-semibold">Vesting schedule</h3>
        <p className="mt-1 max-w-[60ch] text-sm text-ink-2">
          {fmtBps(sale.tgeUnlockBps)} at token launch, then a {fmtDuration(sale.cliffDuration)} cliff, then the rest
          unlocks every second over {fmtDuration(sale.vestingDuration)}.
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
