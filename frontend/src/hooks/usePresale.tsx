import {createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode} from "react";
import {type Address, type ReadContractReturnType} from "viem";
import {presaleAbi, tokenAbi, usdtAbi} from "../contracts/generated";
import {addresses, NATIVE, publicClient} from "../lib/config";
import {useWallet} from "./useWallet";

export type SaleInfo = ReadContractReturnType<typeof presaleAbi, "saleInfo">;
export type Stage = ReadContractReturnType<typeof presaleAbi, "getAllStages">[number];
export type UserInfo = ReadContractReturnType<typeof presaleAbi, "getUserInfo">;
export type Quote = ReadContractReturnType<typeof presaleAbi, "previewPurchase">;

export type TokenMeta = {symbol: string; name: string; decimals: number};

export type User = {
  info: UserInfo;
  ethBalance: bigint;
  usdtBalance: bigint;
  usdtAllowance: bigint;
  tokenBalance: bigint;
  paidUsdt: bigint;
  paidNative: bigint;
  lastFaucetAt: bigint;
};

export type PresaleData = {
  sale: SaleInfo;
  stages: readonly Stage[];
  owner: Address;
  token: TokenMeta;
  usdt: TokenMeta;
  /** Prix d'un ETH en dollars (18 décimales), ou null si l'oracle est indisponible. */
  ethUsd: bigint | null;
  escrowUsdt: bigint;
  escrowNative: bigint;
  blockNumber: bigint;
  blockTimestamp: number;
  user?: User;
};

type PresaleState = {
  data?: PresaleData;
  error?: string;
  /** Horodatage estimé de la chaîne (secondes), mis à jour chaque seconde. */
  now: number;
  refresh: () => Promise<void>;
};

const PresaleContext = createContext<PresaleState | null>(null);

const presale = {address: addresses.presale, abi: presaleAbi} as const;
const usdt = {address: addresses.usdt, abi: usdtAbi} as const;
const token = {address: addresses.token, abi: tokenAbi} as const;

async function loadMeta(): Promise<{token: TokenMeta; usdt: TokenMeta}> {
  const [tSymbol, tName, tDec, uSymbol, uName, uDec] = await Promise.all([
    publicClient.readContract({...token, functionName: "symbol"}),
    publicClient.readContract({...token, functionName: "name"}),
    publicClient.readContract({...token, functionName: "decimals"}),
    publicClient.readContract({...usdt, functionName: "symbol"}),
    publicClient.readContract({...usdt, functionName: "name"}),
    publicClient.readContract({...usdt, functionName: "decimals"}),
  ]);
  return {
    token: {symbol: tSymbol, name: tName, decimals: tDec},
    usdt: {symbol: uSymbol, name: uName, decimals: uDec},
  };
}

async function loadUser(account: Address): Promise<User> {
  const [info, ethBalance, usdtBalance, usdtAllowance, tokenBalance, paidUsdt, paidNative, lastFaucetAt] =
    await Promise.all([
      publicClient.readContract({...presale, functionName: "getUserInfo", args: [account]}),
      publicClient.getBalance({address: account}),
      publicClient.readContract({...usdt, functionName: "balanceOf", args: [account]}),
      publicClient.readContract({...usdt, functionName: "allowance", args: [account, addresses.presale]}),
      publicClient.readContract({...token, functionName: "balanceOf", args: [account]}),
      publicClient.readContract({...presale, functionName: "paidAmount", args: [account, addresses.usdt]}),
      publicClient.readContract({...presale, functionName: "paidAmount", args: [account, NATIVE]}),
      publicClient.readContract({...usdt, functionName: "lastFaucetAt", args: [account]}).catch(() => 0n),
    ]);
  return {info, ethBalance, usdtBalance, usdtAllowance, tokenBalance, paidUsdt, paidNative, lastFaucetAt};
}

export function PresaleProvider({children}: {children: ReactNode}) {
  const {account} = useWallet();
  const [data, setData] = useState<PresaleData>();
  const [error, setError] = useState<string>();
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  const meta = useRef<{token: TokenMeta; usdt: TokenMeta}>();
  // Écart entre l'heure de la chaîne et l'horloge locale (Anvil peut avancer dans le temps).
  const clockOffset = useRef(0);
  const inFlight = useRef(false);

  const refresh = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      meta.current ??= await loadMeta();
      const [sale, stages, owner, ethUsd, escrowUsdt, escrowNative, block, user] = await Promise.all([
        publicClient.readContract({...presale, functionName: "saleInfo"}),
        publicClient.readContract({...presale, functionName: "getAllStages"}),
        publicClient.readContract({...presale, functionName: "owner"}),
        publicClient.readContract({...presale, functionName: "nativeToUsd", args: [10n ** 18n]}).catch(() => null),
        publicClient.readContract({...presale, functionName: "escrowedBalance", args: [addresses.usdt]}),
        publicClient.readContract({...presale, functionName: "escrowedBalance", args: [NATIVE]}),
        publicClient.getBlock(),
        account ? loadUser(account) : Promise.resolve(undefined),
      ]);
      const blockTimestamp = Number(block.timestamp);
      clockOffset.current = blockTimestamp - Math.floor(Date.now() / 1000);
      setNow(blockTimestamp);
      setData({
        sale,
        stages,
        owner,
        ...meta.current,
        ethUsd,
        escrowUsdt,
        escrowNative,
        blockNumber: block.number,
        blockTimestamp,
        user,
      });
      setError(undefined);
    } catch (e) {
      setError(
        "Impossible de lire la prévente. Vérifiez que le nœud tourne et que les contrats sont déployés à ces adresses.",
      );
      console.error(e);
    } finally {
      inFlight.current = false;
    }
  }, [account]);

  // Relit la prévente à chaque nouveau bloc, seulement quand l'onglet est visible. Tout changement de hauteur
  // compte, y compris un retour en arrière : la chaîne de démonstration est remise à zéro chaque nuit.
  useEffect(() => {
    let lastBlock: bigint | undefined;
    let timer: number | undefined;
    let stopped = false;
    let running = false;
    const tick = async () => {
      if (running) return;
      running = true;
      try {
        if (document.visibilityState === "visible") {
          try {
            const n = await publicClient.getBlockNumber({cacheTime: 0});
            if (n !== lastBlock) {
              lastBlock = n;
              await refresh();
            }
          } catch {
            await refresh(); // nœud injoignable : refresh affiche l'erreur
          }
        }
      } finally {
        running = false;
      }
      if (!stopped) {
        window.clearTimeout(timer);
        timer = window.setTimeout(() => void tick(), 2_000);
      }
    };
    void tick();
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      window.clearTimeout(timer);
      void tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Math.floor(Date.now() / 1000) + clockOffset.current), 1000);
    return () => window.clearInterval(id);
  }, []);

  return <PresaleContext.Provider value={{data, error, now, refresh}}>{children}</PresaleContext.Provider>;
}

export function usePresale(): PresaleState {
  const ctx = useContext(PresaleContext);
  if (!ctx) throw new Error("usePresale doit être utilisé dans <PresaleProvider>.");
  return ctx;
}

/** Phase lisible de la prévente, calculée à partir de l'heure estimée de la chaîne. */
export type Phase = "unconfigured" | "upcoming" | "live" | "paused" | "ended" | "soldout";

export function salePhase(sale: SaleInfo, stages: readonly Stage[], now: number): Phase {
  if (sale.startTime === 0n || stages.length === 0) return "unconfigured";
  if (sale.currentStage >= BigInt(stages.length)) return "soldout";
  if (now >= Number(sale.endTime)) return "ended";
  if (now < Number(sale.startTime)) return "upcoming";
  if (sale.paused) return "paused";
  return "live";
}
