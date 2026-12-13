# Interface de la prévente (Vite + React + viem)

| Écran | Contenu |
|---|---|
| Accueil | Prix de l'étape en cours, escalier des 5 étapes, compte à rebours, montant collecté et objectifs |
| Acheter | Paiement en USDT (autorisation puis achat) ou en ETH (oracle), devis exact du contrat (`previewPurchase`), bonus, parrainage, tolérance de prix |
| Mes jetons | Jetons dus, débloqués, réclamés ; calendrier de déblocage ; réclamation ; remboursement si l'objectif minimal est manqué (mode séquestre) |
| Parrainage | Lien `?ref=0x…`, nombre de filleuls, jetons gagnés |
| Derniers achats | Les 50 derniers événements `TokensPurchased` |
| Administration | Visible pour le propriétaire : pause, clôture d'étape, dates, limites, retrait des fonds et des jetons invendus |
| Outils de test | Réseau local uniquement : avancer le temps, USDT/ETH de test, cours du faux oracle |

## Lancer en local

```bash
# 1. Nœud local (un bloc toutes les 2 s, pour que l'heure de la chaîne avance)
~/.foundry/bin/anvil --block-time 2

# 2. Déploiement + configuration (contracts/)
cd contracts
~/.foundry/bin/forge build
~/.foundry/bin/forge script script/DeployLocal.s.sol --rpc-url http://127.0.0.1:8545 --broadcast

# 3. Interface (frontend/) — `npm run dev` recopie d'abord les ABI et les adresses
cd ../frontend
npm install
npm run dev
```

Sans extension de wallet, « Connecter un wallet » propose les comptes de test d'Anvil (propriétaire, acheteurs A/B/C).
Avec MetaMask : réseau `http://127.0.0.1:8545`, chain id `31337`. Après un redémarrage d'Anvil, réinitialisez
l'activité du compte dans MetaMask (sinon erreur de nonce).

Variables du déploiement local (voir `script/DeployLocal.s.sol`) : `FUNDS_MODE` (0 Direct, 1 Séquestre),
`USDT_DECIMALS`, `START_DELAY`, `SALE_DURATION`, `NATIVE_USD_PRICE`, `TREASURY`.

## Autre réseau

1. Déployer, puis écrire les adresses dans `contracts/deployments/<chainId>.json` (même format que `31337.json`).
2. `CHAIN_ID=<chainId> npm run sync`, puis définir `VITE_RPC_URL` et remplacer `foundry` par la chaîne voulue
   dans `src/lib/config.ts`. Les outils de test et les comptes Anvil disparaissent automatiquement hors du réseau 31337.
