# Contrats de la prévente (Foundry)

| Contrat | Description |
|---|---|
| `src/Token.sol` | Jeton ERC-20 à offre fixe (mint unique au déploiement, Permit, Burnable, sans admin) |
| `src/Presale.sol` | Prévente par étapes : achat en USDT/USDC ou en monnaie native (oracle Chainlink), bonus, parrainage, vesting, mode séquestre avec remboursement |
| `src/mocks/MockUSDT.sol` | Faux USDT 6 ou 18 décimales avec `faucet()` — **testnet uniquement** |

Décisions de conception et points d'audit : voir [`AUDIT_NOTES.md`](./AUDIT_NOTES.md).

## Installation

```bash
# Foundry (https://book.getfoundry.sh)
curl -L https://foundry.paradigm.xyz | bash && foundryup

cd contracts
npm install                      # OpenZeppelin Contracts 5.6.1
git clone --depth 1 https://github.com/foundry-rs/forge-std lib/forge-std   # si lib/ est absent
```

## Commandes

```bash
forge build                                   # compilation
forge test                                    # tous les tests (unitaires, fuzzing, invariants)
forge test --match-contract PresaleTest -vvv  # tests unitaires détaillés
FOUNDRY_PROFILE=ci forge test                 # fuzzing/invariants plus intensifs (10 000 runs)
forge coverage --no-match-coverage "(test|script|mocks)/"   # couverture des contrats de production
forge snapshot                                # consommation de gas
```

## Unités à retenir

- Montants en dollars : **18 décimales** (`10 ether` = 10 $), quelles que soient les décimales du stablecoin.
- `Stage.price` : prix d'un jeton entier en dollars à 18 décimales (`0.01 ether` = 0,01 $).
- Bonus, vesting, parrainage : **points de base** (`1_000` = 10 %).
- Adresse zéro comme devise = monnaie native (BNB/ETH).

## Cycle de vie

1. Déploiement (`Presale(token, treasury, owner, FundsMode)`), puis configuration par le propriétaire :
   `setStages`, `setSaleTimes`, `setClaimStartTime`, `setPurchaseLimits`, `setCaps`, `setVesting`,
   `setReferralConfig`, `setAcceptedStablecoin`, `setPriceFeed` (optionnel), `depositSaleTokens`.
2. Transfert de propriété au multisig Safe : `transferOwnership(safe)` puis `acceptOwnership()` depuis le Safe.
3. Prévente : `buyWithStablecoin(coin, amount, referrer, minTokensOut)` / `buyWithNative(referrer, minTokensOut)`.
4. Fin : `withdrawUnsoldTokens(to)` ; en mode Escrow, `withdrawRaisedFunds(devise)` (soft cap atteint)
   ou `refund(devise)` par chaque acheteur (soft cap manqué).
5. TGE : `claim()` selon le calendrier (part au TGE, cliff, déblocage linéaire).
