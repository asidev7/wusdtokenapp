// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC20Burnable} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Burnable.sol";
import {ERC20Permit} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Permit.sol";

/// @title Token — jeton ERC-20 à offre fixe
/// @notice L'intégralité de l'offre est créée une seule fois, au déploiement, au profit de `recipient`.
///         Il n'existe aucune fonction de création (mint) ultérieure, aucune taxe, aucune liste noire
///         et aucun rôle d'administration : le contrat est entièrement non custodial.
/// @dev Extensions : `ERC20Permit` (EIP-2612, approbation par signature) et `ERC20Burnable`
///      (chaque détenteur peut détruire ses propres jetons). Décimales : 18 (valeur par défaut d'OpenZeppelin).
contract Token is ERC20, ERC20Burnable, ERC20Permit {
    /// @notice Le destinataire de l'offre initiale est l'adresse zéro.
    error InvalidRecipient();
    /// @notice L'offre initiale demandée est nulle.
    error InvalidSupply();

    /// @param name_ Nom du jeton (ex. « MonToken »).
    /// @param symbol_ Symbole du jeton (ex. « MTK »).
    /// @param totalSupply_ Offre totale, en unités de base (18 décimales).
    /// @param recipient Adresse qui reçoit l'intégralité de l'offre (idéalement un multisig Safe).
    constructor(string memory name_, string memory symbol_, uint256 totalSupply_, address recipient)
        ERC20(name_, symbol_)
        ERC20Permit(name_)
    {
        if (recipient == address(0)) revert InvalidRecipient();
        if (totalSupply_ == 0) revert InvalidSupply();
        _mint(recipient, totalSupply_);
    }
}
