import {useState} from "react";
import {usePresale} from "../hooks/usePresale";
import {addresses, chain, isLocalChain, networkLabel} from "../lib/config";

/** Adresses complètes des contrats, pour que chacun puisse les vérifier sur la chaîne. */
export function Contracts() {
  const {data} = usePresale();
  const [copied, setCopied] = useState<string>();

  const rows = [
    {label: "Contrat de prévente", address: addresses.presale},
    {label: `Jeton ${data?.token.symbol ?? ""}`.trim(), address: addresses.token},
    {label: `${data?.usdt.symbol ?? "USDT"}${isLocalChain ? " de test" : ""}`, address: addresses.usdt},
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
        {networkLabel}, identifiant de chaîne <span className="num">{chain.id}</span>.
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
                aria-label={`Copier l'adresse : ${r.label}`}
              >
                {copied === r.address ? "Copiée" : "Copier"}
              </button>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
