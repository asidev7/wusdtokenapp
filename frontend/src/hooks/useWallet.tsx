import {createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode} from "react";
import {createWalletClient, custom, http, type Address, type EIP1193Provider, type WalletClient} from "viem";
import {privateKeyToAccount} from "viem/accounts";
import {chain, isDemoChain, isLocalChain, RPC_URL, testAccounts} from "../lib/config";

/** Wallet annoncé par l'extension du navigateur (EIP-6963). */
export type InjectedWallet = {uuid: string; name: string; icon: string; provider: EIP1193Provider};

type Connection = {kind: "injected"; walletName: string} | {kind: "test"; label: string};

type WalletState = {
  wallets: InjectedWallet[];
  account?: Address;
  chainId?: number;
  connection?: Connection;
  walletClient?: WalletClient;
  wrongNetwork: boolean;
  connecting: boolean;
  error?: string;
  connectInjected: (wallet: InjectedWallet) => Promise<void>;
  connectTestAccount: (index: number) => void;
  disconnect: () => void;
  switchNetwork: () => Promise<void>;
};

const WalletContext = createContext<WalletState | null>(null);
const STORAGE_KEY = "presale.connection";

function remember(value: {kind: "injected"; uuid: string; name: string} | {kind: "test"; index: number} | null) {
  try {
    if (value) localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* stockage indisponible : la connexion ne sera simplement pas mémorisée */
  }
}

function recall(): {kind: "injected"; uuid: string; name: string} | {kind: "test"; index: number} | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/** Découvre les wallets du navigateur (EIP-6963), avec repli sur window.ethereum. */
function useInjectedWallets(): InjectedWallet[] {
  const [wallets, setWallets] = useState<InjectedWallet[]>([]);

  useEffect(() => {
    const found = new Map<string, InjectedWallet>();
    const onAnnounce = (event: Event) => {
      const {info, provider} = (event as CustomEvent).detail as {
        info: {uuid: string; name: string; icon: string};
        provider: EIP1193Provider;
      };
      found.set(info.uuid, {uuid: info.uuid, name: info.name, icon: info.icon, provider});
      setWallets([...found.values()]);
    };
    window.addEventListener("eip6963:announceProvider", onAnnounce);
    window.dispatchEvent(new Event("eip6963:requestProvider"));

    const fallback = window.setTimeout(() => {
      const legacy = (window as unknown as {ethereum?: EIP1193Provider}).ethereum;
      if (found.size === 0 && legacy) {
        setWallets([{uuid: "legacy", name: "Wallet du navigateur", icon: "", provider: legacy}]);
      }
    }, 400);

    return () => {
      window.removeEventListener("eip6963:announceProvider", onAnnounce);
      window.clearTimeout(fallback);
    };
  }, []);

  return wallets;
}

export function WalletProvider({children}: {children: ReactNode}) {
  const wallets = useInjectedWallets();
  const [provider, setProvider] = useState<EIP1193Provider>();
  const [account, setAccount] = useState<Address>();
  const [chainId, setChainId] = useState<number>();
  const [connection, setConnection] = useState<Connection>();
  const [testKeyIndex, setTestKeyIndex] = useState<number>();
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string>();

  const disconnect = useCallback(() => {
    setProvider(undefined);
    setAccount(undefined);
    setChainId(undefined);
    setConnection(undefined);
    setTestKeyIndex(undefined);
    remember(null);
  }, []);

  const connectInjected = useCallback(async (wallet: InjectedWallet) => {
    setConnecting(true);
    setError(undefined);
    try {
      const accounts = (await wallet.provider.request({method: "eth_requestAccounts"})) as Address[];
      const id = (await wallet.provider.request({method: "eth_chainId"})) as string;
      setProvider(wallet.provider);
      setAccount(accounts[0]);
      setChainId(Number(id));
      setTestKeyIndex(undefined);
      setConnection({kind: "injected", walletName: wallet.name});
      remember({kind: "injected", uuid: wallet.uuid, name: wallet.name});
    } catch (e) {
      const code = (e as {code?: number}).code;
      setError(code === 4001 ? "Connexion refusée dans le wallet." : (e as Error).message);
    } finally {
      setConnecting(false);
    }
  }, []);

  const connectTestAccount = useCallback((index: number) => {
    if (!isLocalChain) return;
    setProvider(undefined);
    setTestKeyIndex(index);
    setAccount(testAccounts[index].address);
    setChainId(chain.id);
    setConnection({kind: "test", label: testAccounts[index].label});
    setError(undefined);
    remember({kind: "test", index});
  }, []);

  // Suit les changements de compte et de réseau faits dans l'extension.
  useEffect(() => {
    if (!provider?.on) return;
    const onAccounts = (accounts: string[]) => {
      if (accounts.length === 0) disconnect();
      else setAccount(accounts[0] as Address);
    };
    const onChain = (id: string) => setChainId(Number(id));
    provider.on("accountsChanged", onAccounts);
    provider.on("chainChanged", onChain);
    return () => {
      provider.removeListener?.("accountsChanged", onAccounts);
      provider.removeListener?.("chainChanged", onChain);
    };
  }, [provider, disconnect]);

  // Restaure la dernière connexion (sans fenêtre de confirmation : eth_accounts).
  useEffect(() => {
    const saved = recall();
    if (!saved) return;
    if (saved.kind === "test") {
      if (testAccounts[saved.index]) connectTestAccount(saved.index);
      return;
    }
    const wallet = wallets.find((w) => w.uuid === saved.uuid || w.name === saved.name);
    if (!wallet || provider) return;
    wallet.provider
      .request({method: "eth_accounts"})
      .then(async (accounts) => {
        const list = accounts as Address[];
        if (list.length === 0) return;
        const id = (await wallet.provider.request({method: "eth_chainId"})) as string;
        setProvider(wallet.provider);
        setAccount(list[0]);
        setChainId(Number(id));
        setConnection({kind: "injected", walletName: wallet.name});
      })
      .catch(() => undefined);
  }, [wallets, provider, connectTestAccount]);

  const switchNetwork = useCallback(async () => {
    if (!provider) return;
    const hexId = `0x${chain.id.toString(16)}`;
    try {
      await provider.request({method: "wallet_switchEthereumChain", params: [{chainId: hexId}]});
    } catch (e) {
      const code = (e as {code?: number}).code;
      if (code !== 4902) {
        setError("Changement de réseau refusé.");
        return;
      }
      await provider.request({
        method: "wallet_addEthereumChain",
        params: [
          {
            chainId: hexId,
            chainName: isDemoChain ? "Prévente (démo Anvil)" : isLocalChain ? "Anvil (local)" : chain.name,
            rpcUrls: [RPC_URL],
            nativeCurrency: chain.nativeCurrency,
          },
        ],
      });
    }
  }, [provider]);

  const walletClient = useMemo<WalletClient | undefined>(() => {
    if (testKeyIndex !== undefined) {
      return createWalletClient({
        account: privateKeyToAccount(testAccounts[testKeyIndex].key),
        chain,
        transport: http(RPC_URL),
      });
    }
    if (provider && account) return createWalletClient({account, chain, transport: custom(provider)});
    return undefined;
  }, [provider, account, testKeyIndex]);

  const value: WalletState = {
    wallets,
    account,
    chainId,
    connection,
    walletClient,
    wrongNetwork: account !== undefined && chainId !== chain.id,
    connecting,
    error,
    connectInjected,
    connectTestAccount,
    disconnect,
    switchNetwork,
  };

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function useWallet(): WalletState {
  const ctx = useContext(WalletContext);
  if (!ctx) throw new Error("useWallet doit être utilisé dans <WalletProvider>.");
  return ctx;
}
