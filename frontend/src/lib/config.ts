import {createPublicClient, createTestClient, http, type Address, type Hex} from "viem";
import {foundry} from "viem/chains";
import {deployment} from "../contracts/generated";

export const RPC_URL: string = import.meta.env.VITE_RPC_URL ?? "http://127.0.0.1:8545";

export const chain = {...foundry, rpcUrls: {default: {http: [RPC_URL]}}};
export const isLocalChain = chain.id === 31337;
/** Anvil hébergé sur un serveur (démo publique, partagée et remise à zéro chaque nuit), pas sur cette machine. */
export const isDemoChain = isLocalChain && !/^https?:\/\/(127\.0\.0\.1|localhost)([:/]|$)/.test(RPC_URL);
export const networkLabel = isDemoChain ? "Réseau de démonstration" : isLocalChain ? "Réseau de test local" : chain.name;

export const addresses = {
  presale: deployment.presale as Address,
  token: deployment.token as Address,
  usdt: deployment.usdt as Address,
  priceFeed: deployment.priceFeed as Address,
  owner: deployment.owner as Address,
};

/** Clé utilisée par le contrat pour la monnaie native. */
export const NATIVE: Address = "0x0000000000000000000000000000000000000000";

// Les lectures d'un même rafraîchissement partent en une seule requête JSON-RPC groupée.
export const publicClient = createPublicClient({chain, transport: http(RPC_URL, {batch: true}), pollingInterval: 2_000});

/** Client des méthodes propres à Anvil (avance du temps, soldes de test). Réseau local uniquement. */
export const testClient = createTestClient({chain, mode: "anvil", transport: http(RPC_URL, {batch: true})});

/**
 * Comptes de test publics d'Anvil (mnémonique « test test … junk »). Ces clés sont connues de tous :
 * elles ne servent qu'au réseau local et ne doivent jamais recevoir de fonds réels.
 */
export const testAccounts: {label: string; address: Address; key: Hex}[] = [
  {
    label: "Propriétaire (admin)",
    address: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
    key: "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80",
  },
  {
    label: "Acheteur A",
    address: "0x70997970C51812dc3A010C7d01b50e0d17dc79C8",
    key: "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
  },
  {
    label: "Acheteur B",
    address: "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
    key: "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a",
  },
  {
    label: "Acheteur C",
    address: "0x90F79bf6EB2c4f870365E785982E1f101E93b906",
    key: "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6",
  },
];

/** Compte d'Anvil réservé aux outils de test (mise à jour du faux oracle). */
export const toolsAccountKey: Hex = "0xdbda1821b80551c9d65939329250298aa3472ba22feea921c0cf5d620ea67b97";
