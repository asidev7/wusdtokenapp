// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console} from "forge-std/Script.sol";
import {Token} from "../src/Token.sol";
import {Presale} from "../src/Presale.sol";
import {MockUSDT} from "../src/mocks/MockUSDT.sol";
import {MockV3Aggregator} from "../test/mocks/Mocks.sol";
import {PresaleConfig} from "./PresaleConfig.sol";

/// @title DeployLocal — déploiement complet sur un nœud Anvil local (chain id 31337), pour le frontend
/// @notice Déploie un faux USDT, un faux oracle ETH/USD, le jeton et la prévente, puis configure la prévente avec
///         les valeurs de `PresaleConfig`. Écrit les adresses dans `deployments/<chainId>.json`.
///
///         anvil
///         forge script script/DeployLocal.s.sol --rpc-url http://127.0.0.1:8545 --broadcast
///
/// @dev Variables d'environnement facultatives :
///      - `PRIVATE_KEY`     : déployeur et propriétaire (défaut : compte n° 0 d'Anvil) ;
///      - `TREASURY`        : trésorerie (défaut : compte n° 9 d'Anvil) ;
///      - `FUNDS_MODE`      : 0 = Direct, 1 = Escrow (défaut : 1) ;
///      - `USDT_DECIMALS`   : 6 (Ethereum) ou 18 (BSC) (défaut : 6) ;
///      - `START_DELAY`     : délai avant l'ouverture de la prévente, en secondes (défaut : 60) ;
///      - `SALE_DURATION`   : durée de la prévente, en secondes (défaut : 30 jours) ;
///      - `NATIVE_USD_PRICE`: prix de la monnaie native en dollars, 8 décimales (défaut : 3 000 $).
contract DeployLocal is Script {
    uint256 internal constant ANVIL_KEY_0 = 0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80;
    address internal constant ANVIL_ACCOUNT_9 = 0xa0Ee7A142d267C1f36714E4a8F75612F20a79720;

    function run() external {
        require(block.chainid == 31337, "DeployLocal: Anvil (31337) uniquement");

        uint256 key = vm.envOr("PRIVATE_KEY", ANVIL_KEY_0);
        address deployer = vm.addr(key);
        address treasury = vm.envOr("TREASURY", ANVIL_ACCOUNT_9);
        Presale.FundsMode mode = Presale.FundsMode(vm.envOr("FUNDS_MODE", uint256(1)));
        uint8 usdtDecimals = uint8(vm.envOr("USDT_DECIMALS", uint256(6)));
        // Le dernier bloc d'Anvil peut dater de son lancement : on part de l'heure réelle si elle est plus récente.
        uint256 nowTs = vm.unixTime() / 1000;
        if (block.timestamp > nowTs) nowTs = block.timestamp;
        uint64 start = uint64(nowTs + vm.envOr("START_DELAY", uint256(60)));
        uint64 end = start + uint64(vm.envOr("SALE_DURATION", uint256(30 days)));
        int256 nativePrice = int256(vm.envOr("NATIVE_USD_PRICE", uint256(3_000e8)));

        vm.startBroadcast(key);

        MockUSDT usdt = new MockUSDT("Tether USD (test)", "USDT", usdtDecimals);
        MockV3Aggregator feed = new MockV3Aggregator(8, nativePrice);
        Token token = new Token(
            PresaleConfig.TOKEN_NAME, PresaleConfig.TOKEN_SYMBOL, PresaleConfig.TOKEN_SUPPLY, deployer
        );
        Presale presale = new Presale(token, treasury, deployer, mode);

        presale.setStages(PresaleConfig.defaultStages());
        presale.setSaleTimes(start, end);
        presale.setClaimStartTime(end);
        presale.setPurchaseLimits(PresaleConfig.MIN_PURCHASE_USD, PresaleConfig.MAX_PER_WALLET_USD);
        presale.setCaps(PresaleConfig.SOFT_CAP_USD, PresaleConfig.HARD_CAP_USD);
        presale.setVesting(PresaleConfig.TGE_UNLOCK_BPS, PresaleConfig.CLIFF_DURATION, PresaleConfig.VESTING_DURATION);
        presale.setReferralConfig(PresaleConfig.REFERRER_BPS, PresaleConfig.REFEREE_BPS);
        presale.setAcceptedStablecoin(address(usdt), true);
        presale.setPriceFeed(address(feed), 1 days);

        token.approve(address(presale), PresaleConfig.PRESALE_ALLOCATION);
        presale.depositSaleTokens(PresaleConfig.PRESALE_ALLOCATION);

        vm.stopBroadcast();

        string memory obj = "deployment";
        vm.serializeUint(obj, "chainId", block.chainid);
        vm.serializeUint(obj, "deployBlock", block.number);
        vm.serializeAddress(obj, "owner", deployer);
        vm.serializeAddress(obj, "treasury", treasury);
        vm.serializeAddress(obj, "usdt", address(usdt));
        vm.serializeAddress(obj, "priceFeed", address(feed));
        vm.serializeAddress(obj, "token", address(token));
        string memory json = vm.serializeAddress(obj, "presale", address(presale));
        vm.writeJson(json, string.concat(vm.projectRoot(), "/deployments/", vm.toString(block.chainid), ".json"));

        console.log("Token   ", address(token));
        console.log("Presale ", address(presale));
        console.log("USDT    ", address(usdt));
        console.log("Oracle  ", address(feed));
    }
}
