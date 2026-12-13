// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {Token} from "../src/Token.sol";
import {Presale} from "../src/Presale.sol";
import {MockUSDT} from "../src/mocks/MockUSDT.sol";
import {MockNonStandardUSDT, MockV3Aggregator} from "./mocks/Mocks.sol";
import {PresaleConfig} from "../script/PresaleConfig.sol";
import {PresaleBase} from "./utils/PresaleBase.sol";

/// @notice Acteur aléatoire des tests d'invariants : achète (USDT 18/6 déc., natif), réclame, se fait rembourser,
///         fait avancer le temps. Les variables « ghost » enregistrent ce qui a réellement été payé.
contract PresaleHandler is Test {
    Presale public immutable presale;
    Token public immutable token;
    MockUSDT public immutable usdt18;
    MockNonStandardUSDT public immutable usdt6;
    address public immutable owner;

    address[] public actors;

    uint256 public ghostUsd;
    uint256 public ghostPaid18;
    uint256 public ghostPaid6;
    uint256 public ghostPaidNative;
    uint256 public ghostRefunded18;
    uint256 public ghostRefunded6;
    uint256 public ghostRefundedNative;
    uint256 public calls;

    constructor(Presale presale_, Token token_, MockUSDT usdt18_, MockNonStandardUSDT usdt6_, address owner_) {
        presale = presale_;
        token = token_;
        usdt18 = usdt18_;
        usdt6 = usdt6_;
        owner = owner_;
        for (uint256 i = 0; i < 6; ++i) {
            actors.push(makeAddr(string.concat("actor", vm.toString(i))));
        }
    }

    function actorCount() external view returns (uint256) {
        return actors.length;
    }

    function buy18(uint256 actorSeed, uint256 amount, uint256 refSeed) external {
        address actor = _actor(actorSeed);
        amount = bound(amount, 10 ether, 300_000 ether);
        deal(address(usdt18), actor, amount, true);
        vm.startPrank(actor);
        usdt18.approve(address(presale), amount);
        try presale.buyWithStablecoin(address(usdt18), amount, _referrer(refSeed), 0) {
            ghostUsd += amount;
            ghostPaid18 += amount;
        } catch {}
        vm.stopPrank();
        ++calls;
    }

    function buy6(uint256 actorSeed, uint256 units, uint256 refSeed) external {
        address actor = _actor(actorSeed);
        units = bound(units, 10e6, 300_000e6);
        usdt6.mint(actor, units);
        vm.startPrank(actor);
        usdt6.approve(address(presale), 0);
        usdt6.approve(address(presale), units);
        try presale.buyWithStablecoin(address(usdt6), units, _referrer(refSeed), 0) {
            ghostUsd += units * 1e12;
            ghostPaid6 += units;
        } catch {}
        vm.stopPrank();
        ++calls;
    }

    function buyNative(uint256 actorSeed, uint256 value, uint256 refSeed) external {
        address actor = _actor(actorSeed);
        value = bound(value, 0.02 ether, 500 ether);
        vm.deal(actor, value);
        vm.prank(actor);
        try presale.buyWithNative{value: value}(_referrer(refSeed), 0) {
            ghostUsd += presale.nativeToUsd(value);
            ghostPaidNative += value;
        } catch {}
        ++calls;
    }

    function claim(uint256 actorSeed) external {
        address actor = _actor(actorSeed);
        vm.prank(actor);
        try presale.claim() {} catch {}
        ++calls;
    }

    function refund(uint256 actorSeed, uint256 currencySeed) external {
        address actor = _actor(actorSeed);
        uint256 c = currencySeed % 3;
        address currency = c == 0 ? address(usdt18) : c == 1 ? address(usdt6) : address(0);
        uint256 paid = presale.paidAmount(actor, currency);
        vm.prank(actor);
        try presale.refund(currency) {
            if (c == 0) ghostRefunded18 += paid;
            else if (c == 1) ghostRefunded6 += paid;
            else ghostRefundedNative += paid;
        } catch {}
        ++calls;
    }

    function warp(uint256 secs) external {
        secs = bound(secs, 0, 7 days);
        vm.warp(block.timestamp + secs);
        // Garde l'oracle frais pour que les achats natifs restent possibles pendant la prévente.
        MockV3Aggregator(address(presale.priceFeed())).setAnswer(600e8);
        ++calls;
    }

    function advanceStage() external {
        vm.prank(owner);
        try presale.advanceStage() {} catch {}
        ++calls;
    }

    function _actor(uint256 seed) internal view returns (address) {
        return actors[seed % actors.length];
    }

    /// @dev Parrain choisi parmi les acteurs (ou aucun), pour que la somme des soldes dus soit vérifiable.
    function _referrer(uint256 seed) internal view returns (address) {
        uint256 i = seed % (actors.length + 1);
        return i == actors.length ? address(0) : actors[i];
    }
}

/// @notice Invariants communs aux deux modes.
abstract contract PresaleInvariantBase is PresaleBase {
    PresaleHandler internal handler;

    function _setUpHandler(Presale.FundsMode mode) internal {
        presale = _deployPresale(mode);
        _raiseLimits(presale);
        vm.prank(owner);
        presale.setCaps(PresaleConfig.SOFT_CAP_USD, 2_000_000 ether);
        _warpToStart();

        handler = new PresaleHandler(presale, token, usdt18, usdt6, owner);
        targetContract(address(handler));
    }

    function _sumPurchased() internal view returns (uint256 sum) {
        uint256 n = handler.actorCount();
        for (uint256 i = 0; i < n; ++i) {
            sum += presale.purchasedTokens(handler.actors(i));
        }
    }

    /// @notice somme(purchasedTokens) == totalTokensSold (aucun jeton créé ou perdu par la comptabilité).
    function invariant_SumOfBalancesEqualsTotalSold() public view {
        assertEq(_sumPurchased(), presale.totalTokensSold());
    }

    /// @notice somme(purchasedTokens) ≤ tokens déposés, et chaque étape reste dans son stock.
    function invariant_SoldWithinDepositedAndStageStock() public view {
        assertLe(presale.totalTokensSold(), presale.totalTokensDeposited());
        Presale.Stage[] memory s = presale.getAllStages();
        uint256 sumStock;
        for (uint256 i = 0; i < s.length; ++i) {
            assertLe(s[i].tokensSold, s[i].tokensAvailable);
            sumStock += s[i].tokensAvailable;
        }
        assertLe(presale.totalTokensSold(), sumStock);
    }

    /// @notice claimed ≤ purchased pour chaque acheteur, et le total réclamé est cohérent.
    function invariant_ClaimedNeverExceedsPurchased() public view {
        uint256 n = handler.actorCount();
        uint256 sumClaimed;
        for (uint256 i = 0; i < n; ++i) {
            address a = handler.actors(i);
            uint256 claimed = presale.claimedTokens(a);
            if (!presale.refundsEnabled()) assertLe(claimed, presale.purchasedTokens(a));
            assertEq(token.balanceOf(a), claimed);
            sumClaimed += claimed;
        }
        assertEq(sumClaimed, presale.totalTokensClaimed());
    }

    /// @notice Conservation des jetons : rien ne sort du contrat autrement que par une réclamation.
    function invariant_TokenConservation() public view {
        assertEq(token.balanceOf(address(presale)) + presale.totalTokensClaimed(), presale.totalTokensDeposited());
    }

    /// @notice Solvabilité : le contrat détient toujours de quoi honorer toutes les réclamations futures.
    function invariant_Solvent() public view {
        assertGe(token.balanceOf(address(presale)), presale.tokensReserved());
        assertEq(presale.tokenDeficit(), 0);
    }

    /// @notice Le total collecté correspond aux paiements réussis et ne dépasse jamais le hard cap.
    function invariant_RaisedMatchesPayments() public view {
        assertEq(presale.totalRaisedUsd(), handler.ghostUsd());
        assertLe(presale.totalRaisedUsd(), presale.hardCap());
    }
}

/// @notice Invariants en mode Direct : chaque paiement arrive intégralement à la trésorerie.
contract PresaleDirectInvariantTest is PresaleInvariantBase {
    function setUp() public override {
        super.setUp();
        _setUpHandler(Presale.FundsMode.Direct);
    }

    function invariant_TreasuryReceivesEverything() public view {
        assertEq(usdt18.balanceOf(treasury), handler.ghostPaid18());
        assertEq(usdt6.balanceOf(treasury), handler.ghostPaid6());
        assertEq(treasury.balance, handler.ghostPaidNative());
        assertEq(usdt18.balanceOf(address(presale)), 0);
        assertEq(address(presale).balance, 0);
    }
}

/// @notice Invariants en mode Escrow : le séquestre correspond exactement aux paiements non remboursés.
contract PresaleEscrowInvariantTest is PresaleInvariantBase {
    function setUp() public override {
        super.setUp();
        _setUpHandler(Presale.FundsMode.Escrow);
    }

    function invariant_EscrowMatchesBalances() public view {
        assertEq(presale.escrowedBalance(address(usdt18)), usdt18.balanceOf(address(presale)));
        assertEq(presale.escrowedBalance(address(usdt6)), usdt6.balanceOf(address(presale)));
        assertEq(presale.escrowedBalance(address(0)), address(presale).balance);
        assertEq(usdt18.balanceOf(address(presale)), handler.ghostPaid18() - handler.ghostRefunded18());
        assertEq(usdt6.balanceOf(address(presale)), handler.ghostPaid6() - handler.ghostRefunded6());
        assertEq(address(presale).balance, handler.ghostPaidNative() - handler.ghostRefundedNative());
    }

    function invariant_EscrowEqualsSumOfPaid() public view {
        uint256 n = handler.actorCount();
        uint256 sum18;
        for (uint256 i = 0; i < n; ++i) {
            sum18 += presale.paidAmount(handler.actors(i), address(usdt18));
        }
        assertEq(sum18, presale.escrowedBalance(address(usdt18)));
    }
}
