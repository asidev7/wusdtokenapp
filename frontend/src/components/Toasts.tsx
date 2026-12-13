import {useTx} from "../hooks/useTx";

export function Toasts() {
  const {toasts, dismiss} = useTx();
  return (
    <div className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex flex-col items-end gap-2 sm:left-auto sm:w-96" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          role={t.tone === "error" ? "alert" : "status"}
          className={`pointer-events-auto flex w-full items-start gap-3 rounded-lg border bg-sheet px-4 py-3 shadow-[0_18px_40px_-20px_rgb(14_42_36/0.55)] ${
            t.tone === "error" ? "border-danger/50" : t.tone === "success" ? "border-note/50" : "border-rule"
          }`}
        >
          <span
            className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${t.tone === "error" ? "bg-danger" : t.tone === "success" ? "bg-note" : "animate-pulse bg-foil"}`}
            aria-hidden="true"
          />
          <div className="min-w-0 flex-1">
            <p className={`font-semibold ${t.tone === "error" ? "text-danger" : ""}`}>{t.title}</p>
            {t.detail && <p className="text-sm text-ink-2">{t.detail}</p>}
            {t.hash && <p className="num truncate text-xs text-ink-2">Transaction {t.hash}</p>}
          </div>
          <button className="-m-1 rounded p-1 text-ink-2 hover:text-ink" onClick={() => dismiss(t.id)} aria-label="Fermer la notification">
            <svg viewBox="0 0 20 20" className="h-4 w-4" aria-hidden="true">
              <path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      ))}
    </div>
  );
}
