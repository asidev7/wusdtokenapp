import {useState} from "react";
import {usePresale} from "../hooks/usePresale";
import {addresses, chain, isLocalChain} from "../lib/config";

/** Adresses complètes des contrats, pour que chacun puisse les vérifier sur la chaîne. */
export function Contracts() {
  const {data} = usePresale();
  const [copied, setCopied] = useState<string>();

  const rows = [
    {label: "Presale contract", address: addresses.presale},
    {label: `${data?.token.symbol ?? ""} token`.trim(), address: addresses.token},
    {label: `${isLocalChain ? "Test " : ""}${data?.usdt.symbol ?? "USDT"}`, address: addresses.usdt},
  ];

  const copy = async (address: string) => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(address);
      window.setTimeout(() => setCopied(undefined), 2000);
    } catch {
      setCopied(undefined);
    }
  };

  return (
    <div>
      <p className="text-ink-2">
        Chain ID <span className="num">{chain.id}</span>.
      </p>
      <dl className="mt-5 space-y-5">
        {rows.map((r) => (
          <div key={r.address}>
            <dt className="text-sm font-semibold">{r.label}</dt>
            <dd className="mt-1 flex items-start gap-3">
              <code className="num min-w-0 flex-1 break-all font-sans text-sm text-ink-2">{r.address}</code>
              <button
                className="shrink-0 rounded px-1.5 py-0.5 text-sm font-semibold text-note hover:bg-sheet"
                onClick={() => void copy(r.address)}
                aria-label={`Copy address: ${r.label}`}
              >
                {copied === r.address ? "Copied" : "Copy"}
              </button>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
