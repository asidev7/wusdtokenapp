// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Token} from "../../src/Token.sol";
import {Presale} from "../../src/Presale.sol";
import {MockUSDT} from "../../src/mocks/MockUSDT.sol";
import {MockNonStandardUSDT, MockV3Aggregator} from "../mocks/Mocks.sol";
import {PresaleConfig} from "../../script/PresaleConfig.sol";

/// @notice Socle commun des tests : déploie le jeton, deux USDT (18 et 6 décimales, ce dernier non standard),
///         un oracle BNB/USD à 600 $, et une prévente configurée avec les valeurs de la section 0.
abstract contract PresaleBase is Test {
    uint256 internal constant SUPPLY = PresaleConfig.TOKEN_SUPPLY;
    uint256 internal constant ALLOCATION = PresaleConfig.PRESALE_ALLOCATION;
    int256 internal constant BNB_PRICE = 600e8; // 600 $ (8 décimales)

    address internal owner = makeAddr("owner");
    address internal treasury = makeAddr("treasury");
    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");
    address internal carol = makeAddr("carol");

    Token internal token;
    MockUSDT internal usdt18;
    MockNonStandardUSDT internal usdt6;
    MockV3Aggregator internal feed;
    Presale internal presale;

    uint64 internal startAt;
    uint64 internal endAt;
    uint64 internal claimAt;

    function setUp() public virtual {
        vm.warp(1_750_000_000);
        token = new Token(PresaleConfig.TOKEN_NAME, PresaleConfig.TOKEN_SYMBOL, SUPPLY, owner);
        usdt18 = new MockUSDT("Tether USD", "USDT", 18);
        usdt6 = new MockNonStandardUSDT();
        feed = new MockV3Aggregator(8, BNB_PRICE);
        presale = _deployPresale(Presale.FundsMode.Direct);
    }

    /// @dev Déploie et configure une prévente complète (dates, étapes, limites, vesting, parrainage, dépôt).
    function _deployPresale(Presale.FundsMode mode) internal returns (Presale p) {
        startAt = uint64(block.timestamp + 1 hours);
        endAt = startAt + 30 days;
        claimAt = endAt + 1 days;

        p = new Presale(IERC20(address(token)), treasury, owner, mode);
        vm.startPrank(owner);
        p.setStages(PresaleConfig.defaultStages());
        p.setSaleTimes(startAt, endAt);
        p.setClaimStartTime(claimAt);
        p.setPurchaseLimits(PresaleConfig.MIN_PURCHASE_USD, PresaleConfig.MAX_PER_WALLET_USD);
        p.setCaps(PresaleConfig.SOFT_CAP_USD, PresaleConfig.HARD_CAP_USD);
        p.setVesting(PresaleConfig.TGE_UNLOCK_BPS, PresaleConfig.CLIFF_DURATION, PresaleConfig.VESTING_DURATION);
        p.setReferralConfig(PresaleConfig.REFERRER_BPS, PresaleConfig.REFEREE_BPS);
        p.setAcceptedStablecoin(address(usdt18), true);
        p.setAcceptedStablecoin(address(usdt6), true);
        p.setPriceFeed(address(feed), 1 hours);
        token.approve(address(p), ALLOCATION);
        p.depositSaleTokens(ALLOCATION);
        vm.stopPrank();
    }

    /// @dev Relève les plafonds (avant le début) pour tester les gros achats et le passage d'étapes.
    function _raiseLimits(Presale p) internal {
        vm.startPrank(owner);
        p.setPurchaseLimits(PresaleConfig.MIN_PURCHASE_USD, 100_000_000 ether);
        p.setCaps(PresaleConfig.SOFT_CAP_USD, 100_000_000 ether);
        vm.stopPrank();
    }

    function _warpToStart() internal {
        vm.warp(startAt);
        feed.setAnswer(BNB_PRICE);
    }

    function _warpToClaim() internal {
        vm.warp(claimAt);
    }

    /// @dev Crédite `user` en USDT 18 décimales, approuve et achète `usd` dollars entiers.
    function _buy18(Presale p, address user, uint256 usd, address referrer) internal returns (uint256) {
        return _buy18Raw(p, user, usd * 1e18, referrer);
    }

    /// @dev Achat en USDT 18 décimales d'un montant brut (unités de base).
    function _buy18Raw(Presale p, address user, uint256 amount, address referrer) internal returns (uint256) {
        deal(address(usdt18), user, usdt18.balanceOf(user) + amount, true);
        vm.startPrank(user);
        usdt18.approve(address(p), amount);
        uint256 tokens = p.buyWithStablecoin(address(usdt18), amount, referrer, 0);
        vm.stopPrank();
        return tokens;
    }

    /// @dev Prépare un achat de `usd` dollars en USDT 18 décimales et vérifie qu'il échoue avec `err`.
    ///      (`vm.expectRevert` doit précéder directement l'appel à la prévente, pas `deal`/`approve`.)
    function _expectBuy18Revert(Presale p, address user, uint256 usd, address referrer, bytes memory err) internal {
        uint256 amount = usd * 1e18;
        deal(address(usdt18), user, usdt18.balanceOf(user) + amount, true);
        vm.prank(user);
        usdt18.approve(address(p), amount);
        vm.prank(user);
        vm.expectRevert(err);
        p.buyWithStablecoin(address(usdt18), amount, referrer, 0);
    }

    /// @dev Même chose avec l'USDT non standard à 6 décimales (approbation remise à zéro d'abord).
    function _buy6(Presale p, address user, uint256 usd, address referrer) internal returns (uint256) {
        uint256 amount = usd * 1e6;
        usdt6.mint(user, amount);
        vm.startPrank(user);
        usdt6.approve(address(p), 0);
        usdt6.approve(address(p), amount);
        uint256 tokens = p.buyWithStablecoin(address(usdt6), amount, referrer, 0);
        vm.stopPrank();
        return tokens;
    }

    function _buyNative(Presale p, address user, uint256 weiAmount, address referrer) internal returns (uint256) {
        vm.deal(user, user.balance + weiAmount);
        vm.prank(user);
        return p.buyWithNative{value: weiAmount}(referrer, 0);
    }

    /// @dev Calcul de référence indépendant du contrat : jetons pour `usd` (18 déc.) dans une étape, sans débordement.
    function _expectedTokens(uint256 usd, uint256 price, uint256 bonusBps) internal pure returns (uint256) {
        uint256 base = usd * 1e18 / price;
        return base + base * bonusBps / 10_000;
    }
}
