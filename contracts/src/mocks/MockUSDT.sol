// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @title MockUSDT — faux USDT pour les réseaux de test UNIQUEMENT
/// @notice Ne jamais déployer sur un réseau principal.
///         Déployer en 6 décimales pour reproduire l'USDT d'Ethereum, en 18 décimales pour celui de BSC.
/// @dev `faucet()` est public et limité par un délai entre deux appels par adresse.
contract MockUSDT is ERC20 {
    /// @notice Montant distribué par appel au robinet : 10 000 USDT.
    uint256 public constant FAUCET_UNITS = 10_000;
    /// @notice Délai minimal entre deux appels au robinet pour une même adresse.
    uint256 public constant FAUCET_COOLDOWN = 1 hours;

    uint8 private immutable _decimals;

    /// @notice Horodatage du dernier appel au robinet, par adresse.
    mapping(address => uint256) public lastFaucetAt;

    /// @notice Le robinet a été utilisé trop récemment par cette adresse.
    error FaucetCooldown(uint256 availableAt);
    /// @notice Décimales hors limites (max. 18).
    error InvalidDecimals();

    /// @param decimals_ 6 (USDT Ethereum) ou 18 (USDT BSC).
    constructor(string memory name_, string memory symbol_, uint8 decimals_) ERC20(name_, symbol_) {
        if (decimals_ > 18) revert InvalidDecimals();
        _decimals = decimals_;
    }

    /// @inheritdoc ERC20
    function decimals() public view override returns (uint8) {
        return _decimals;
    }

    /// @notice Envoie 10 000 USDT de test à l'appelant (une fois par heure et par adresse).
    function faucet() external {
        uint256 last = lastFaucetAt[msg.sender];
        if (last != 0 && block.timestamp < last + FAUCET_COOLDOWN) {
            revert FaucetCooldown(last + FAUCET_COOLDOWN);
        }
        lastFaucetAt[msg.sender] = block.timestamp;
        _mint(msg.sender, FAUCET_UNITS * 10 ** _decimals);
    }
}
