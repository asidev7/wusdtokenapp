import {createContext, useCallback, useContext, useRef, useState, type ReactNode} from "react";
import {type Abi, type Address, type ContractFunctionArgs, type ContractFunctionName, type Hash} from "viem";
import {explainError} from "../lib/errors";
import {chain, publicClient} from "../lib/config";
import {usePresale} from "./usePresale";
import {useWallet} from "./useWallet";

export type Toast = {id: number; tone: "info" | "success" | "error"; title: string; detail?: string; hash?: Hash};

type WriteRequest<abi extends Abi, fn extends ContractFunctionName<abi, "nonpayable" | "payable">> = {
  address: Address;
  abi: abi;
  functionName: fn;
  args?: ContractFunctionArgs<abi, "nonpayable" | "payable", fn>;
  value?: bigint;
};

type TxState = {
  toasts: Toast[];
  dismiss: (id: number) => void;
  notify: (toast: Omit<Toast, "id">) => void;
  /** Identifiant de l'action en cours (un seul envoi à la fois), pour afficher l'état des boutons. */
  busy?: string;
  send: <abi extends Abi, fn extends ContractFunctionName<abi, "nonpayable" | "payable">>(
    key: string,
    request: WriteRequest<abi, fn>,
    labels: {pending: string; success: string | (() => string)},
  ) => Promise<boolean>;
};

const TxContext = createContext<TxState | null>(null);

export function TxProvider({children}: {children: ReactNode}) {
  const {walletClient, account, wrongNetwork} = useWallet();
  const {refresh} = usePresale();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [busy, setBusy] = useState<string>();
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => setToasts((list) => list.filter((t) => t.id !== id)), []);

  const notify = useCallback(
    (toast: Omit<Toast, "id">) => {
      const id = nextId.current++;
      setToasts((list) => [...list.slice(-3), {...toast, id}]);
      if (toast.tone !== "error") window.setTimeout(() => dismiss(id), 6000);
      return id;
    },
    [dismiss],
  );

  const send: TxState["send"] = useCallback(
    async (key, request, labels) => {
      if (!walletClient || !account) {
        notify({tone: "error", title: "Connectez un wallet pour continuer."});
        return false;
      }
      if (wrongNetwork) {
        notify({tone: "error", title: `Passez sur le réseau ${chain.name} dans votre wallet.`});
        return false;
      }
      setBusy(key);
      const pendingId = nextId.current;
      try {
        // Simulation d'abord : l'erreur du contrat s'affiche avant toute demande de signature.
        const {request: simulated} = await publicClient.simulateContract({
          ...request,
          account,
        } as Parameters<typeof publicClient.simulateContract>[0]);
        notify({tone: "info", title: labels.pending, detail: "Confirmez dans votre wallet."});
        const hash = await walletClient.writeContract(simulated as Parameters<typeof walletClient.writeContract>[0]);
        const receipt = await publicClient.waitForTransactionReceipt({hash});
        dismiss(pendingId);
        if (receipt.status !== "success") throw new Error("La transaction a échoué sur la chaîne.");
        await refresh();
        notify({
          tone: "success",
          title: typeof labels.success === "function" ? labels.success() : labels.success,
          hash,
        });
        return true;
      } catch (e) {
        dismiss(pendingId);
        notify({tone: "error", title: explainError(e)});
        console.error(e);
        return false;
      } finally {
        setBusy(undefined);
      }
    },
    [walletClient, account, wrongNetwork, notify, dismiss, refresh],
  );

  return <TxContext.Provider value={{toasts, dismiss, notify, busy, send}}>{children}</TxContext.Provider>;
}

export function useTx(): TxState {
  const ctx = useContext(TxContext);
  if (!ctx) throw new Error("useTx doit être utilisé dans <TxProvider>.");
  return ctx;
}
