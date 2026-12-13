import {useEffect, useState} from "react";
import {useWallet} from "../hooks/useWallet";
import {usePresale} from "../hooks/usePresale";
import {chain, isLocalChain, networkLabel} from "../lib/config";
import {shortAddress} from "../lib/format";
import {ConnectDialog} from "./ConnectDialog";

const NAV = [
  {href: "#paliers", label: "Paliers"},
  {href: "#calendrier", label: "Calendrier"},
  {href: "#espace", label: "Mon espace"},
  {href: "#questions", label: "Questions"},
];

export function Header() {
  const {account, connection, wrongNetwork, switchNetwork, disconnect} = useWallet();
  const {data} = usePresale();
  const [open, setOpen] = useState(false);

  // Le panneau d'achat peut demander l'ouverture de la fenêtre de connexion.
  useEffect(() => {
    const onRequest = () => setOpen(true);
    window.addEventListener("presale:connect", onRequest);
    return () => window.removeEventListener("presale:connect", onRequest);
  }, []);
  const symbol = data?.token.symbol ?? "MTK";

  return (
    <header className="relative z-10">
      <div className="mx-auto flex max-w-page items-center justify-between gap-4 px-4 py-5 sm:px-6">
        <a href="#" className="flex items-center gap-3" aria-label={`Prévente ${symbol}, accueil`}>
          <svg viewBox="0 0 32 32" className="h-9 w-9 shrink-0" aria-hidden="true">
            <rect x="0.75" y="0.75" width="30.5" height="30.5" rx="7" className="fill-vault-2 stroke-gold/60" strokeWidth="1.5" />
            <path d="M7 24h4.5v-4.5H16V15h4.5v-4.5H25" fill="none" className="stroke-gold" strokeWidth="2.6" strokeLinejoin="round" />
          </svg>
          <span className="leading-tight">
            <span className="wide block text-lg font-extrabold tracking-tight">{data?.token.name ?? "MonToken"}</span>
            <span className="block text-sm text-on-vault-2">Prévente {symbol}</span>
          </span>
        </a>

        <nav aria-label="Sections de la page" className="hidden lg:block">
          <ul className="flex gap-7 text-[0.95rem] font-medium text-on-vault-2">
            {NAV.map((n) => (
              <li key={n.href}>
                <a href={n.href} className="transition-colors hover:text-on-vault">
                  {n.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex items-center gap-2 sm:gap-3">
          {isLocalChain && (
            <span className="hidden items-center gap-2 rounded-full border border-on-vault/20 px-3 py-1 text-sm text-on-vault-2 xl:inline-flex">
              <span className="h-2 w-2 rounded-full bg-gold" aria-hidden="true" />
              {networkLabel}
            </span>
          )}
          {account && wrongNetwork && (
            <button className="btn-light" onClick={() => void switchNetwork()}>
              Passer sur {isLocalChain ? networkLabel.toLowerCase() : chain.name}
            </button>
          )}
          {account ? (
            <div className="flex items-center gap-3">
              <span className="hidden text-right text-sm leading-tight sm:block">
                <span className="num block font-semibold">{shortAddress(account)}</span>
                <span className="block text-on-vault-2">
                  {connection?.kind === "test" ? connection.label : connection?.walletName}
                </span>
              </span>
              <button className="btn-outline-light" onClick={disconnect}>
                Déconnecter
              </button>
            </div>
          ) : (
            <button className="btn-light" onClick={() => setOpen(true)}>
              Connecter un wallet
            </button>
          )}
        </div>
      </div>
      <ConnectDialog open={open} onClose={() => setOpen(false)} />
    </header>
  );
}
