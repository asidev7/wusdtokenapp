# Notes pour l'auditeur — Presale.sol / Token.sol

Ce document liste les décisions de conception, les hypothèses et les points que l'auditeur externe
doit examiner en priorité. Il sera complété à chaque phase.

## Périmètre

| Fichier | Rôle |
|---|---|
| `src/Token.sol` | ERC-20 à offre fixe (ERC20Permit + ERC20Burnable), aucun rôle admin |
| `src/Presale.sol` | Prévente par étapes, paiement stablecoin/natif, vesting, parrainage, séquestre optionnel |
| `src/interfaces/AggregatorV3Interface.sol` | Interface Chainlink minimale |
| `src/mocks/MockUSDT.sol` | **Testnet uniquement** — ne pas auditer comme code de production |

Compilateur `0.8.24`, EVM `cancun`, OpenZeppelin Contracts `5.6.1`.

## Décisions de conception

1. **Base interne en USD à 18 décimales.** Les montants de stablecoins sont normalisés
   (`amount * 10^(18 - decimals)`). Les décimales sont lues sur le jeton au moment de son ajout
   (`setAcceptedStablecoin`) ; les stablecoins à plus de 18 décimales sont refusés.
2. **Le stock d'une étape couvre tous les jetons émis** (base + bonus d'étape + bonus filleul +
   récompense parrain). Conséquence : `totalTokensSold ≤ Σ tokensAvailable`, donc déposer
   l'allocation de prévente suffit toujours à honorer tous les achats.
3. **Arrondis en faveur du contrat** : jetons arrondis à l'inférieur, coût d'une étape épuisée
   arrondi au supérieur (`Math.mulDiv(..., Ceil)`), borné par le montant restant (`Math.min`).
   Un reliquat infime (quelques wei de jeton) peut rester invendu dans une étape épuisée ;
   il est récupérable via `withdrawUnsoldTokens` après la fin.
   *Démonstration que `cost ≤ remaining` dans `_fillStage`* — notons `B = ⌊r·U/p⌋` les jetons de base
   achetables avec `r` (= `remaining`), `m` le multiplicateur en points de base, `L` le stock restant.
   La branche plafonnée n'est prise que si `total(B) > L`, avec `total(B) ≤ ⌊B·m/BPS⌋`, donc
   `L < B·m/BPS`, d'où `b = ⌊L·BPS/m⌋ ≤ B`. Alors `⌈b·p/U⌉ ≤ ⌈B·p/U⌉ ≤ r` car `B·p ≤ r·U` et `r` est entier.
   Le `Math.min(cost, remaining)` n'est qu'une ceinture de sécurité.
4. **Achat refusé plutôt que partiellement servi** si le stock restant ne suffit pas
   (`InsufficientSaleSupply`). `previewPurchase` expose `unfilledUsd` pour l'interface.
5. **Protection contre le glissement** : `buyWithStablecoin` et `buyWithNative` prennent un
   paramètre `minTokensOut` (écart volontaire par rapport à la signature du cahier des charges,
   pour protéger l'acheteur d'un changement d'étape ou de prix d'oracle entre la simulation et
   l'exécution).
6. **Deux modes de fonds immuables** (`FundsMode`) :
   - `Direct` : `safeTransferFrom(buyer → treasury)` ; pas de remboursement ; le soft cap est indicatif.
   - `Escrow` : fonds conservés dans le contrat ; remboursement par devise si
     `block.timestamp ≥ endTime && totalRaisedUsd < softCap` ; retrait vers la trésorerie
     possible dès que le soft cap est atteint (même pendant la prévente).
     Les jetons à frais de transfert sont refusés en mode Escrow (contrôle du solde reçu).
7. **Le soft cap et le calendrier de vesting sont figés dès le début de la prévente**
   (`SoftCapLocked`, `VestingLocked`) ; les étapes en cours et passées ne sont plus modifiables
   (`StageLocked`).
8. **Les réclamations et remboursements ne sont pas soumis à la pause** : la pause d'urgence
   ne bloque que les achats. L'administrateur ne peut donc pas geler les fonds des acheteurs.
9. **`renounceOwnership` est désactivé** : une renonciation bloquerait définitivement les fonds
   séquestrés et les jetons invendus.
10. **Aucune fonction admin ne modifie `purchasedTokens`.** Seuls `_purchase` (crédit) et
    `refund` (remise à zéro par l'acheteur lui-même, mode Escrow) écrivent ce mapping.
11. **Parrainage** : le parrain est fixé au premier achat de l'acheteur et doit avoir lui-même
    déjà acheté ; l'auto-parrainage est ignoré (pas de revert). Les récompenses de parrain
    sont créditées dans `purchasedTokens` et suivent le même vesting.
12. **Oracle Chainlink** (paiement natif) : prix > 0, `updatedAt` non nul, non futur, et
    `block.timestamp - updatedAt ≤ maxPriceAge` (configurable, ≤ 2 jours).
13. **Boucles** : seule boucle d'exécution = étapes, bornée par `MAX_STAGES = 20`.
    Aucune boucle sur les acheteurs.

## Points à examiner en priorité

- [ ] Exactitude de `_quote` / `_fillStage` (passage d'étapes, arrondis, cas `c.total == left`).
- [ ] Cohérence `quoteTokens` / `previewPurchase` ↔ `buyWithStablecoin` / `buyWithNative`
      (le frontend s'appuie dessus pour afficher le résultat exact).
- [ ] Interaction remboursement ↔ réclamation : `claim` est bloqué quand `refundsEnabled()`.
      `setClaimStartTime` impose `claimStart ≥ endTime`, `setSaleTimes` impose `end ≤ claimStart`.
- [ ] Pouvoirs résiduels de l'administrateur (à documenter publiquement) :
      - repousser `claimStartTime` indéfiniment tant que le TGE n'est pas atteint ;
      - raccourcir ou prolonger la prévente (`setSaleTimes`, uniquement avant la fin) ;
      - clore l'étape en cours (`advanceStage`), modifier les étapes futures ;
      - changer la trésorerie, les stablecoins acceptés, l'oracle, les limites, le parrainage ;
      - mettre les achats en pause.
- [ ] Mode Escrow : un acheteur ayant payé en plusieurs devises appelle `refund` une fois par devise ;
      ses jetons dus sont annulés au premier appel.
- [ ] USDT Ethereum (pas de valeur de retour, `approve` non nul → non nul refusé) :
      couvert par `SafeERC20` côté contrat ; la remise à zéro de l'autorisation est gérée côté frontend.
- [ ] Réseaux L2 (Base…) : **pas de contrôle du « sequencer uptime feed » Chainlink**. À ajouter si le
      paiement natif est activé sur un L2.
- [ ] Limite par wallet contournable avec plusieurs adresses (limite inhérente sans KYC on-chain).
- [ ] Parrainage : un utilisateur peut parrainer un second wallet qu'il contrôle (coût : un achat
      minimal). Le bonus est donc assimilable à une remise accessible à tous ; à valider côté marketing.
- [ ] `withdrawUnsoldTokens` après une fin anticipée par épuisement du stock, avant `endTime`.

## Propriétés vérifiées par les tests

Voir `test/Presale.invariant.t.sol` :

- `Σ purchasedTokens == totalTokensSold ≤ totalTokensDeposited` et chaque étape ≤ son stock ;
- `claimedTokens[a] ≤ purchasedTokens[a]`, `Σ claimed == totalTokensClaimed` ;
- conservation : `balance(presale) + totalTokensClaimed == totalTokensDeposited` ;
- solvabilité : `balance(presale) ≥ tokensReserved()` ;
- `totalRaisedUsd` == somme des paiements réussis, `≤ hardCap` ;
- mode Direct : la trésorerie reçoit exactement chaque paiement ;
- mode Escrow : `escrowedBalance == solde réel == Σ paidAmount` (paiements − remboursements).
