import {useEffect, useRef} from "react";
import {useWallet} from "../hooks/useWallet";
import {isLocalChain, testAccounts} from "../lib/config";
import {shortAddress} from "../lib/format";

export function ConnectDialog({open, onClose}: {open: boolean; onClose: () => void}) {
  const {wallets, connectInjected, connectTestAccount, connecting, error, account} = useWallet();
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    if (account && open) onClose();
  }, [account, open, onClose]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className="w-[min(28rem,calc(100vw-2rem))] rounded-xl border border-rule bg-sheet p-0 text-ink shadow-[0_30px_80px_-30px_rgb(114_76_232/0.5)] backdrop:bg-black/70 backdrop:backdrop-blur-sm"
    >
      <div className="p-6">
        <div className="mb-5 flex items-start justify-between gap-4">
          <h2 className="semiwide text-xl font-bold">Connecter un wallet</h2>
          <button className="-m-1 rounded p-1 text-ink-2 hover:text-ink" onClick={onClose} aria-label="Fermer">
            <svg viewBox="0 0 20 20" className="h-5 w-5" aria-hidden="true">
              <path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        {wallets.length > 0 ? (
          <ul className="space-y-2">
            {wallets.map((w) => (
              <li key={w.uuid}>
                <button
                  className="flex w-full items-center gap-3 rounded-lg border border-rule px-4 py-3 text-left font-semibold hover:border-note hover:bg-paper disabled:opacity-50"
                  disabled={connecting}
                  onClick={() => void connectInjected(w)}
                >
                  {w.icon ? (
                    <img src={w.icon} alt="" className="h-7 w-7 rounded" />
                  ) : (
                    <span className="h-7 w-7 rounded bg-rule" aria-hidden="true" />
                  )}
                  {w.name}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-lg border border-dashed border-rule px-4 py-3 text-ink-2">
            Aucun wallet détecté dans ce navigateur. Installez MetaMask, Rabby ou un autre wallet compatible, puis
            rechargez la page.
          </p>
        )}

        {error && <p className="mt-3 text-sm text-danger">{error}</p>}

        {isLocalChain && (
          <div className="mt-6 border-t border-rule pt-5">
            <h3 className="font-semibold">Comptes de test Anvil</h3>
            <p className="mt-1 text-sm text-ink-2">
              Sans extension : ces comptes signent directement depuis la page. Ils n'existent que sur le réseau local.
            </p>
            <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {testAccounts.map((a, i) => (
                <li key={a.address}>
                  <button
                    className="w-full rounded-lg border border-rule px-3 py-2.5 text-left hover:border-note hover:bg-paper"
                    onClick={() => connectTestAccount(i)}
                  >
                    <span className="block text-sm font-semibold">{a.label}</span>
                    <span className="num block text-sm text-ink-2">{shortAddress(a.address)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </dialog>
  );
}
