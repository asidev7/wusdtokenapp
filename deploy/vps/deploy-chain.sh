#!/usr/bin/env bash
# Déploie les contrats de la prévente sur l'Anvil de démonstration dès que le nœud répond.
# Lancé par wusd-anvil.service (ExecStartPost) : Anvil repart d'une chaîne vide à chaque démarrage, et le
# déploiement redonne les mêmes adresses que contracts/deployments/31337.json (compte n° 0, nonces 0 à n).
set -euo pipefail

FOUNDRY=/opt/foundry/bin
RPC=http://127.0.0.1:8545

cd /opt/wusd-demo/contracts

for _ in $(seq 1 60); do
  "$FOUNDRY/cast" chain-id --rpc-url "$RPC" >/dev/null 2>&1 && break
  sleep 1
done

"$FOUNDRY/forge" script script/DeployLocal.s.sol --rpc-url "$RPC" --broadcast --offline
