// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title AggregatorV3Interface — interface minimale d'un flux de prix Chainlink
/// @dev Copie réduite de l'interface officielle Chainlink (seules les fonctions utilisées par la prévente).
interface AggregatorV3Interface {
    /// @notice Nombre de décimales de la réponse (8 pour les paires */USD).
    function decimals() external view returns (uint8);

    /// @notice Dernière donnée de prix publiée.
    function latestRoundData()
        external
        view
        returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound);
}
