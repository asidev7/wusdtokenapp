// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Presale} from "../src/Presale.sol";

/// @title PresaleConfig — valeurs par défaut du projet (section 0 du cahier des charges)
/// @notice Toutes ces valeurs sont des EXEMPLES repris du cahier des charges. Elles peuvent être surchargées par
///         variables d'environnement dans les scripts de déploiement. Montants en dollars : 18 décimales.
library PresaleConfig {
    string internal constant TOKEN_NAME = "MonToken";
    string internal constant TOKEN_SYMBOL = "MTK";
    uint256 internal constant TOKEN_SUPPLY = 1_000_000_000 ether; // 1 milliard MTK (18 décimales)
    uint256 internal constant PRESALE_ALLOCATION = 200_000_000 ether; // 20 %

    uint256 internal constant MIN_PURCHASE_USD = 10 ether; // 10 USDT
    uint256 internal constant MAX_PER_WALLET_USD = 10_000 ether; // 10 000 USDT
    uint256 internal constant SOFT_CAP_USD = 100_000 ether; // 100 000 USDT
    uint256 internal constant HARD_CAP_USD = 500_000 ether; // 500 000 USDT

    // HYPOTHÈSES (absentes de la section 0) : 20 % au TGE, cliff 30 jours, puis 180 jours linéaires.
    uint16 internal constant TGE_UNLOCK_BPS = 2_000;
    uint64 internal constant CLIFF_DURATION = 30 days;
    uint64 internal constant VESTING_DURATION = 180 days;

    // HYPOTHÈSES : parrain +5 %, filleul +2 % (en jetons de base).
    uint16 internal constant REFERRER_BPS = 500;
    uint16 internal constant REFEREE_BPS = 200;

    /// @notice Étapes de prix progressives (section 0).
    function defaultStages() internal pure returns (Presale.StageConfig[] memory s) {
        s = new Presale.StageConfig[](5);
        s[0] = Presale.StageConfig({price: 0.010 ether, tokensAvailable: 40_000_000 ether, bonusBps: 1_000});
        s[1] = Presale.StageConfig({price: 0.015 ether, tokensAvailable: 40_000_000 ether, bonusBps: 700});
        s[2] = Presale.StageConfig({price: 0.020 ether, tokensAvailable: 40_000_000 ether, bonusBps: 500});
        s[3] = Presale.StageConfig({price: 0.025 ether, tokensAvailable: 40_000_000 ether, bonusBps: 300});
        s[4] = Presale.StageConfig({price: 0.030 ether, tokensAvailable: 40_000_000 ether, bonusBps: 0});
    }
}
