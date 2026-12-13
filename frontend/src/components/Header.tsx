import {useEffect, useState} from "react";
import {useWallet} from "../hooks/useWallet";
import {usePresale} from "../hooks/usePresale";
import {chain, isLocalChain, networkLabel} from "../lib/config";
import {shortAddress} from "../lib/format";
import {ConnectDialog} from "./ConnectDialog";

export const NAV = [
  {href: "#accueil", label: "Accueil"},
  {href: "#projets", label: "Projets"},
  {href: "#ressources", label: "Ressources"},
];

/** Marque du projet : les paliers de prix, en escalier. */
export function Logo({className = "h-9 w-9"}: {className?: string}) {
  return (
    <svg viewBox="0 0 32 32" className={`shrink-0 ${className}`} aria-hidden="true">
      <defs>
        <linearGradient id="logo-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#b073ff" />
          <stop offset="1" stopColor="#5d3bc9" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="url(#logo-bg)" />
      <path d="M8 23h4v-4h4v-4h4v-4h4" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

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
    <header className="sticky top-0 z-40 border-b border-rule/70 bg-night/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-page items-center gap-4 px-4 py-3.5 sm:px-6">
        <a href="#accueil" className="flex items-center gap-2.5" aria-label={`${data?.token.name ?? "MonToken"}, accueil`}>
          <Logo />
          <span className="font-display text-xl leading-none">{data?.token.name ?? "MonToken"}</span>
        </a>

        <nav aria-label="Navigation principale" className="ml-6 hidden md:block">
          <ul className="flex gap-1">
            {NAV.map((n) => (
              <li key={n.href}>
                <a href={n.href} className="rounded-lg px-3 py-2 text-[0.95rem] font-medium text-ink-2 transition-colors hover:bg-raised hover:text-ink">
                  {n.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="ml-auto flex items-center gap-2">
          {isLocalChain && (
            <span className="mono-label hidden items-center gap-2 rounded-lg border border-rule px-2.5 py-2 xl:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-sun" aria-hidden="true" />
              {networkLabel}
            </span>
          )}
          <a href="#acheter" className="btn-primary hidden sm:inline-flex">
            Acheter des {symbol}
          </a>
          {account && wrongNetwork ? (
            <button className="btn-danger" onClick={() => void switchNetwork()}>
              Passer sur {isLocalChain ? networkLabel.toLowerCase() : chain.name}
            </button>
          ) : account ? (
            <>
              <span
                className="hidden items-center gap-2 rounded-lg border border-rule px-3 py-2 text-[0.95rem] font-semibold lg:inline-flex"
                title={connection?.kind === "test" ? connection.label : connection?.walletName}
              >
                <span className="h-2 w-2 rounded-full bg-signal-live" aria-hidden="true" />
                <span className="num">{shortAddress(account)}</span>
              </span>
              <button className="btn-quiet" onClick={disconnect}>
                Déconnecter
              </button>
            </>
          ) : (
            <button className="btn-quiet" onClick={() => setOpen(true)}>
              Connecter un wallet
            </button>
          )}
        </div>
      </div>

      <nav aria-label="Navigation principale (mobile)" className="border-t border-rule/70 md:hidden">
        <ul className="mx-auto flex max-w-page gap-1 px-2 py-1">
          {NAV.map((n) => (
            <li key={n.href}>
              <a href={n.href} className="block rounded-lg px-3 py-2 text-sm font-medium text-ink-2 hover:text-ink">
                {n.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <ConnectDialog open={open} onClose={() => setOpen(false)} />
    </header>
  );
}
