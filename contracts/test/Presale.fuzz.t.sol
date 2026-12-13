// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Presale} from "../src/Presale.sol";
import {PresaleBase} from "./utils/PresaleBase.sol";

/// @notice Tests de fuzzing : cohérence simulation/achat, normalisation des décimales, monotonie, bornes de prix,
///         comptabilité des étapes et calendrier de déblocage.
contract PresaleFuzzTest is PresaleBase {
    /// @dev Capacité totale de la prévente ≈ 3,857 M$ ; on reste en dessous pour ne pas épuiser le stock.
    uint256 internal constant MAX_FUZZ_USD = 3_500_000 ether;

    function setUp() public override {
        super.setUp();
        _raiseLimits(presale);
        _warpToStart();
    }

    /// @notice Le simulateur (quoteTokens) renvoie exactement ce que l'achat crédite, passage d'étapes compris.
    function testFuzz_QuoteMatchesPurchase(uint256 amount) public {
        amount = bound(amount, 10 ether, MAX_FUZZ_USD);
        (uint256 quoted, uint256 bonus) = presale.quoteTokens(address(usdt18), amount);
        uint256 got = _buy18Raw(presale, alice, amount, address(0));
        assertEq(got, quoted);
        assertEq(presale.purchasedTokens(alice), quoted);
        assertLe(bonus, quoted);
    }

    /// @notice Une seconde simulation après un premier achat reste exacte (état d'étape modifié).
    function testFuzz_QuoteMatchesSequentialPurchases(uint256 a, uint256 b) public {
        a = bound(a, 10 ether, MAX_FUZZ_USD / 2);
        b = bound(b, 10 ether, MAX_FUZZ_USD / 2);
        _buy18Raw(presale, alice, a, address(0));
        (uint256 quoted,) = presale.quoteTokens(address(usdt18), b);
        assertEq(_buy18Raw(presale, bob, b, address(0)), quoted);
    }

    /// @notice 1 USDT à 6 décimales = 1 USDT à 18 décimales.
    function testFuzz_DecimalsEquivalence(uint256 units) public view {
        units = bound(units, 10e6, MAX_FUZZ_USD / 1e12);
        (uint256 a, uint256 ba) = presale.quoteTokens(address(usdt6), units);
        (uint256 b, uint256 bb) = presale.quoteTokens(address(usdt18), units * 1e12);
        assertEq(a, b);
        assertEq(ba, bb);
    }

    /// @notice Payer plus ne donne jamais moins de jetons.
    function testFuzz_QuoteMonotonic(uint256 x, uint256 y) public view {
        x = bound(x, 1, MAX_FUZZ_USD);
        y = bound(y, x, MAX_FUZZ_USD);
        (uint256 a,) = presale.quoteTokens(address(usdt18), x);
        (uint256 b,) = presale.quoteTokens(address(usdt18), y);
        assertLe(a, b);
    }

    /// @notice Les jetons reçus restent encadrés par le meilleur et le pire prix possibles.
    function testFuzz_PriceBounds(uint256 amount) public {
        amount = bound(amount, 10 ether, MAX_FUZZ_USD);
        uint256 got = _buy18Raw(presale, alice, amount, address(0));
        // Borne haute : tout au prix de l'étape 1 (0,01 $) avec son bonus de 10 %.
        assertLe(got, amount * 1e18 / 0.01 ether * 11_000 / 10_000);
        // Borne basse : tout au prix de l'étape 5 (0,03 $) sans bonus, à quelques unités d'arrondi près.
        assertGe(got + 10, amount * 1e18 / 0.03 ether);
    }

    /// @notice La simulation détaillée avec parrainage correspond à l'achat réel, pour le filleul comme pour le parrain.
    function testFuzz_PreviewMatchesReferralPurchase(uint256 a, uint256 b) public {
        a = bound(a, 10 ether, 1_000_000 ether);
        b = bound(b, 10 ether, 1_000_000 ether);
        _buy18Raw(presale, alice, a, address(0));
        uint256 aliceBefore = presale.purchasedTokens(alice);

        Presale.Quote memory q = presale.previewPurchase(bob, address(usdt18), b, alice);
        assertEq(q.referrer, alice);
        assertEq(_buy18Raw(presale, bob, b, alice), q.buyerTokens);
        assertEq(presale.purchasedTokens(alice) - aliceBefore, q.referrerReward);
        assertEq(q.buyerTokens, q.baseTokens + q.stageBonusTokens + q.referralBonusTokens);
    }

    /// @notice Paiement natif : la simulation correspond à l'achat, quel que soit le prix de l'oracle.
    function testFuzz_NativePurchase(int256 price, uint256 value) public {
        price = bound(price, 50e8, 10_000e8);
        feed.setAnswer(price);
        uint256 minWei = 10 ether * 1e8 / uint256(price) + 1; // ≥ 10 $
        uint256 maxWei = 1_000_000 ether * 1e8 / uint256(price);
        value = bound(value, minWei, maxWei);

        uint256 usd = value * uint256(price) * 1e10 / 1e18;
        assertEq(presale.nativeToUsd(value), usd);
        Presale.Quote memory q = presale.previewPurchase(alice, address(0), value, address(0));
        assertEq(_buyNative(presale, alice, value, address(0)), q.buyerTokens);
        assertEq(treasury.balance, value);
    }

    /// @notice Après une suite d'achats aléatoires, la comptabilité des étapes reste exacte.
    function testFuzz_StageAccounting(uint256[6] memory amounts) public {
        address[6] memory buyers = [alice, bob, carol, makeAddr("d"), makeAddr("e"), makeAddr("f")];
        for (uint256 i = 0; i < amounts.length; ++i) {
            uint256 amt = bound(amounts[i], 10 ether, MAX_FUZZ_USD / 6);
            address ref = i == 0 ? address(0) : buyers[i - 1];
            _buy18Raw(presale, buyers[i], amt, ref);
        }

        uint256 sumStages;
        Presale.Stage[] memory s = presale.getAllStages();
        for (uint256 i = 0; i < s.length; ++i) {
            assertLe(s[i].tokensSold, s[i].tokensAvailable);
            sumStages += s[i].tokensSold;
        }
        uint256 sumUsers;
        for (uint256 i = 0; i < buyers.length; ++i) {
            sumUsers += presale.purchasedTokens(buyers[i]);
        }
        assertEq(sumStages, presale.totalTokensSold());
        assertEq(sumUsers, presale.totalTokensSold());
        assertLe(presale.totalTokensSold(), ALLOCATION);
    }

    /// @notice Le déblocage est monotone dans le temps, borné par le total, et complet à la fin.
    function testFuzz_VestingMonotonicAndBounded(uint256 total, uint256 t1, uint256 t2) public view {
        total = bound(total, 0, 1e30);
        t1 = bound(t1, claimAt - 10 days, claimAt + 400 days);
        t2 = bound(t2, t1, claimAt + 400 days);
        uint256 v1 = presale.vestedAmountAt(total, t1);
        uint256 v2 = presale.vestedAmountAt(total, t2);
        assertLe(v1, v2);
        assertLe(v2, total);
        assertEq(presale.vestedAmountAt(total, claimAt + 30 days + 180 days), total);
        assertEq(presale.vestedAmountAt(total, claimAt - 1), 0);
    }

    /// @notice Des réclamations successives ne dépassent jamais le dû, et la dernière solde le compte.
    function testFuzz_ClaimsNeverExceedPurchased(uint256 amount, uint256 d1, uint256 d2) public {
        amount = bound(amount, 10 ether, 1_000_000 ether);
        _buy18Raw(presale, alice, amount, address(0));
        uint256 owed = presale.purchasedTokens(alice);

        d1 = bound(d1, 0, 300 days);
        d2 = bound(d2, d1, 300 days);
        uint256 end = d2 > 210 days ? d2 : 210 days; // 30 j de cliff + 180 j linéaires
        uint256[3] memory times = [uint256(claimAt) + d1, uint256(claimAt) + d2, uint256(claimAt) + end];
        for (uint256 i = 0; i < times.length; ++i) {
            vm.warp(times[i]);
            if (presale.claimableOf(alice) == 0) continue;
            vm.prank(alice);
            presale.claim();
            assertLe(presale.claimedTokens(alice), owed);
        }
        assertEq(token.balanceOf(alice), owed);
        assertEq(presale.claimedTokens(alice), owed);
    }
}
