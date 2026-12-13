# wusdtokenapp

Prévente d'un jeton ERC-20 : prix par paliers, paiement en USDT ou en ETH, parrainage, séquestre avec
remboursement, puis déblocage progressif des jetons.

- **Démo** : https://wusdtokenapp.vercel.app (réseau de test, fonds sans valeur, remis à zéro chaque nuit)
- **RPC de la démo** : https://wusd-rpc.72-62-181-25.sslip.io (Anvil, chain id 31337)

| Dossier | Contenu |
|---|---|
| [`contracts/`](./contracts) | Contrats Foundry (`Token`, `Presale`), tests, script de déploiement. Voir [`contracts/README.md`](./contracts/README.md) et [`contracts/AUDIT_NOTES.md`](./contracts/AUDIT_NOTES.md). |
| [`frontend/`](./frontend) | Interface Vite + React + viem. Voir [`frontend/README.md`](./frontend/README.md). |
| [`deploy/vps/`](./deploy/vps) | Chaîne de démonstration sur le VPS : service systemd, remise à zéro nocturne, vhost Nginx. |

## Cloner

```bash
git clone --recurse-submodules https://github.com/asidev7/wusdtokenapp.git
cd wusdtokenapp/contracts && npm install    # OpenZeppelin
```

Pour lancer tout en local (Anvil, déploiement, interface), suivre [`frontend/README.md`](./frontend/README.md).

## Démo hébergée

**Chaîne (VPS `myvps`, 72.62.181.25).** `wusd-anvil.service` lance Anvil sur `127.0.0.1:8545` (un bloc toutes
les 2 s), puis `deploy-chain.sh` déploie les contrats avec `script/DeployLocal.s.sol`. Une chaîne vide redonne
toujours les adresses de `contracts/deployments/31337.json`. `wusd-anvil-reset.timer` redémarre le service chaque
nuit à 3 h UTC. Le RPC est public, comme les clés des comptes de test : la remise à zéro répare ce que les
visiteurs ont modifié et borne la mémoire d'Anvil (environ 70 Mo par jour ; plafond systemd à 512 Mo).

| Sur le VPS | |
|---|---|
| `/opt/foundry/bin` | Foundry v1.10.1 (installé depuis l'archive : `foundryup` confond le processus `anvil` de Dovecot avec celui de Foundry) |
| `/opt/wusd-demo/contracts` | Sources des contrats, compilées sur place (utilisateur système `wusd`) |
| `/etc/nginx/sites-available/wusd-rpc` | HTTPS (Let's Encrypt via sslip.io, renouvellement automatique), 15 requêtes/s par IP |

Mettre à jour les contrats de la démo :

```bash
cd contracts
rsync -az --delete --relative --exclude .git ./foundry.toml ./src ./script ./test/mocks \
  ./lib/forge-std/src ./node_modules/@openzeppelin/contracts myvps:/opt/wusd-demo/contracts/
ssh myvps 'chown -R wusd:wusd /opt/wusd-demo && cd /opt/wusd-demo/contracts \
  && sudo -u wusd env HOME=/opt/wusd-demo /opt/foundry/bin/forge build && systemctl restart wusd-anvil'
```

Si les ABI ou l'ordre des déploiements changent, relancer `npm run sync` dans `frontend/` et committer
`src/contracts/generated.ts` : le build Vercel n'a pas Foundry et réutilise ce fichier.

**Interface (Vercel, projet `wusdtokenapp`, relié à ce dépôt).** Dossier racine `frontend/`, variable
`VITE_RPC_URL` = URL du RPC ci-dessus. Chaque push sur `main` redéploie la production ; les autres branches
donnent une prévisualisation.
