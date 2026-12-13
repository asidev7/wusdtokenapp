import {useState} from "react";
import {usePresale} from "../hooks/usePresale";
import {useWallet} from "../hooks/useWallet";
import {fmtAmount, fmtBps, shortAddress} from "../lib/format";
import {openConnectDialog} from "./BuyPanel";
import {Empty} from "./MyTokens";

export function Referral() {
  const {data} = usePresale();
  const {account} = useWallet();
  const [copied, setCopied] = useState(false);

  if (!data) return null;
  const {sale, token, user} = data;
  const rates = (
    <p className="max-w-[60ch] text-ink-2">
      Anyone who buys with your link gets {fmtBps(sale.refereeBonusBps)} extra {token.symbol}, and you receive{" "}
      {fmtBps(sale.referralBonusBps)} of the tokens they buy. Rewards follow the same vesting schedule as your
      purchases.
    </p>
  );

  if (!account || !user) {
    return (
      <Empty>
        {rates}
        <button className="btn-primary mt-4" onClick={openConnectDialog}>
          Connect wallet
        </button>
      </Empty>
    );
  }

  const link = `${window.location.origin}${window.location.pathname}?ref=${account}`;
  const canRefer = user.info.contributedUsd > 0n;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="grid gap-10 lg:grid-cols-2">
      <div>
        {rates}
        {canRefer ? (
          <div className="mt-6">
            <label htmlFor="ref-link" className="label">
              Your referral link
            </label>
            <div className="flex gap-2">
              <input id="ref-link" readOnly value={link} className="field num min-w-0 text-sm" onFocus={(e) => e.target.select()} />
              <button className="btn-quiet shrink-0" onClick={() => void copy()}>
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
          </div>
        ) : (
          <p className="mt-6 rounded-lg border border-dashed border-rule px-4 py-3 text-ink-2">
            Make a first purchase to activate your link: only buyers can refer.
          </p>
        )}
        {user.info.referrer !== "0x0000000000000000000000000000000000000000" && (
          <p className="mt-4 text-sm text-ink-2">
            You were referred by <span className="num font-semibold text-ink">{shortAddress(user.info.referrer)}</span>.
          </p>
        )}
      </div>

      <dl className="grid grid-cols-2 gap-6 self-start">
        <div className="border-t-2 border-ink pt-3">
          <dt className="text-ink-2">Referrals</dt>
          <dd className="wide mt-1 text-4xl font-black">{user.info.referralCount.toString()}</dd>
        </div>
        <div className="border-t-2 border-ink pt-3">
          <dt className="text-ink-2">Tokens earned</dt>
          <dd className="wide mt-1 text-4xl font-black">
            {fmtAmount(user.info.referralRewards, token.decimals, {compact: true})}
          </dd>
          <dd className="text-sm text-ink-2">{token.symbol}</dd>
        </div>
      </dl>
    </div>
  );
}
