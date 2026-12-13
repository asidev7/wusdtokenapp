// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Presale} from "../src/Presale.sol";
import {PresaleConfig} from "../script/PresaleConfig.sol";
import {PresaleBase} from "./utils/PresaleBase.sol";
import {
    MockERC20,
    MockFeeToken,
    MockV3Aggregator,
    RejectingReceiver,
    ReentrantToken,
    ReentrantBuyer
} from "./mocks/Mocks.sol";

/// @notice Tests unitaires de la prévente (mode Direct par défaut, mode Escrow dans les sections dédiées).
contract PresaleTest is PresaleBase {
    // =============================================================================================
    // Constructeur et configuration
    // =============================================================================================

    function test_Constructor_SetsImmutables() public view {
        assertEq(address(presale.saleToken()), address(token));
        assertEq(presale.tokenUnit(), 1e18);
        assertEq(presale.treasury(), treasury);
        assertEq(presale.owner(), owner);
        assertEq(uint8(presale.fundsMode()), uint8(Presale.FundsMode.Direct));
        assertEq(presale.totalTokensDeposited(), ALLOCATION);
        assertEq(token.balanceOf(address(presale)), ALLOCATION);
    }

    function test_Constructor_RevertsOnZeroAddresses() public {
        vm.expectRevert(Presale.ZeroAddress.selector);
        new Presale(IERC20(address(0)), treasury, owner, Presale.FundsMode.Direct);
        vm.expectRevert(Presale.ZeroAddress.selector);
        new Presale(IERC20(address(token)), address(0), owner, Presale.FundsMode.Direct);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableInvalidOwner.selector, address(0)));
        new Presale(IERC20(address(token)), treasury, address(0), Presale.FundsMode.Direct);
    }

    function test_AdminFunctions_OnlyOwner() public {
        bytes memory err = abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, alice);
        Presale.StageConfig memory cfg = Presale.StageConfig(1e16, 1e18, 0);
        vm.startPrank(alice);
        vm.expectRevert(err);
        presale.setStages(PresaleConfig.defaultStages());
        vm.expectRevert(err);
        presale.updateStage(1, cfg);
        vm.expectRevert(err);
        presale.advanceStage();
        vm.expectRevert(err);
        presale.setSaleTimes(startAt, endAt);
        vm.expectRevert(err);
        presale.setClaimStartTime(claimAt);
        vm.expectRevert(err);
        presale.setPurchaseLimits(1, 2);
        vm.expectRevert(err);
        presale.setCaps(1, 2);
        vm.expectRevert(err);
        presale.setVesting(0, 0, 0);
        vm.expectRevert(err);
        presale.setReferralConfig(0, 0);
        vm.expectRevert(err);
        presale.setAcceptedStablecoin(address(usdt18), false);
        vm.expectRevert(err);
        presale.setTreasury(alice);
        vm.expectRevert(err);
        presale.setPriceFeed(address(0), 0);
        vm.expectRevert(err);
        presale.pause();
        vm.expectRevert(err);
        presale.unpause();
        vm.expectRevert(err);
        presale.depositSaleTokens(1);
        vm.expectRevert(err);
        presale.withdrawUnsoldTokens(alice);
        vm.expectRevert(err);
        presale.withdrawRaisedFunds(address(usdt18));
        vm.expectRevert(err);
        presale.recoverERC20(address(usdt18), 1);
        vm.expectRevert(err);
        presale.renounceOwnership();
        vm.stopPrank();
    }

    function test_RenounceOwnership_Disabled() public {
        vm.prank(owner);
        vm.expectRevert(Presale.RenounceOwnershipDisabled.selector);
        presale.renounceOwnership();
    }

    function test_Ownable2Step_Transfer() public {
        address safe = makeAddr("safe");
        vm.prank(owner);
        presale.transferOwnership(safe);
        assertEq(presale.owner(), owner);
        assertEq(presale.pendingOwner(), safe);
        vm.prank(safe);
        presale.acceptOwnership();
        assertEq(presale.owner(), safe);
    }

    // ---- Étapes ----

    function test_SetStages_StoresStagesAndEmits() public {
        Presale p = new Presale(IERC20(address(token)), treasury, owner, Presale.FundsMode.Direct);
        Presale.StageConfig[] memory cfg = PresaleConfig.defaultStages();
        vm.expectEmit(address(p));
        emit Presale.StageUpdated(0, cfg[0].price, cfg[0].tokensAvailable, cfg[0].bonusBps);
        vm.expectEmit(address(p));
        emit Presale.StageUpdated(1, cfg[1].price, cfg[1].tokensAvailable, cfg[1].bonusBps);
        vm.prank(owner);
        p.setStages(cfg);

        Presale.Stage[] memory s = p.getAllStages();
        assertEq(s.length, 5);
        assertEq(p.stageCount(), 5);
        assertEq(s[0].price, 0.01 ether);
        assertEq(s[4].price, 0.03 ether);
        assertEq(s[2].bonusBps, 500);
        assertEq(p.remainingTokens(), ALLOCATION);
    }

    function test_SetStages_ReplacesExistingAndResetsStage() public {
        vm.startPrank(owner);
        presale.advanceStage();
        assertEq(presale.currentStage(), 1);
        Presale.StageConfig[] memory cfg = new Presale.StageConfig[](1);
        cfg[0] = Presale.StageConfig(1 ether, 1000 ether, 0);
        presale.setStages(cfg);
        vm.stopPrank();
        assertEq(presale.stageCount(), 1);
        assertEq(presale.currentStage(), 0);
    }

    function test_SetStages_Reverts() public {
        vm.startPrank(owner);
        vm.expectRevert(Presale.InvalidStageCount.selector);
        presale.setStages(new Presale.StageConfig[](0));
        vm.expectRevert(Presale.InvalidStageCount.selector);
        presale.setStages(new Presale.StageConfig[](21));

        Presale.StageConfig[] memory cfg = new Presale.StageConfig[](1);
        cfg[0] = Presale.StageConfig(0, 1 ether, 0);
        vm.expectRevert(Presale.InvalidStageConfig.selector);
        presale.setStages(cfg);
        cfg[0] = Presale.StageConfig(1 ether, 0, 0);
        vm.expectRevert(Presale.InvalidStageConfig.selector);
        presale.setStages(cfg);
        cfg[0] = Presale.StageConfig(1 ether, 1 ether, 5_001);
        vm.expectRevert(Presale.InvalidStageConfig.selector);
        presale.setStages(cfg);
        vm.stopPrank();

        _warpToStart();
        vm.prank(owner);
        vm.expectRevert(Presale.SaleAlreadyStarted.selector);
        presale.setStages(PresaleConfig.defaultStages());
    }

    function test_UpdateStage_BeforeStartAnyStage() public {
        Presale.StageConfig memory cfg = Presale.StageConfig(0.02 ether, 10 ether, 100);
        vm.expectEmit(address(presale));
        emit Presale.StageUpdated(0, 0.02 ether, 10 ether, 100);
        vm.prank(owner);
        presale.updateStage(0, cfg);
        Presale.Stage memory s = presale.getStage(0);
        assertEq(s.price, 0.02 ether);
        assertEq(s.tokensAvailable, 10 ether);
        assertEq(s.bonusBps, 100);
    }

    function test_UpdateStage_AfterStartOnlyFutureStages() public {
        _warpToStart();
        Presale.StageConfig memory cfg = Presale.StageConfig(0.02 ether, 10 ether, 100);
        vm.startPrank(owner);
        vm.expectRevert(abi.encodeWithSelector(Presale.StageLocked.selector, 0));
        presale.updateStage(0, cfg);
        vm.expectRevert(Presale.InvalidStageIndex.selector);
        presale.updateStage(5, cfg);
        cfg.price = 0;
        vm.expectRevert(Presale.InvalidStageConfig.selector);
        presale.updateStage(1, cfg);
        cfg.price = 0.02 ether;
        presale.updateStage(1, cfg);
        vm.stopPrank();
        assertEq(presale.getStage(1).price, 0.02 ether);
    }

    function test_AdvanceStage() public {
        _warpToStart();
        vm.expectEmit(address(presale));
        emit Presale.StageAdvanced(0, 1);
        vm.prank(owner);
        presale.advanceStage();
        assertEq(presale.currentStage(), 1);
        (uint256 idx, Presale.Stage memory s) = presale.getCurrentStage();
        assertEq(idx, 1);
        assertEq(s.price, 0.015 ether);
    }

    function test_AdvanceStage_PastLastStageEndsSale() public {
        _warpToStart();
        vm.startPrank(owner);
        for (uint256 i = 0; i < 5; ++i) presale.advanceStage();
        assertTrue(presale.hasEnded());
        assertFalse(presale.isActive());
        vm.expectRevert(Presale.SaleEnded.selector);
        presale.advanceStage();
        vm.stopPrank();
        (uint256 idx, Presale.Stage memory s) = presale.getCurrentStage();
        assertEq(idx, 5);
        assertEq(s.price, 0);
        assertEq(presale.saleInfo().currentPrice, 0);

        _expectBuy18Revert(presale, alice, 100, address(0), abi.encodeWithSelector(Presale.SaleSoldOut.selector));
    }

    // ---- Dates ----

    function test_SetSaleTimes_BeforeStart() public {
        uint64 s = uint64(block.timestamp + 2 hours);
        vm.expectEmit(address(presale));
        emit Presale.SaleTimesUpdated(s, s + 1 days);
        vm.prank(owner);
        presale.setSaleTimes(s, s + 1 days);
        assertEq(presale.startTime(), s);
        assertEq(presale.endTime(), s + 1 days);
    }

    function test_SetSaleTimes_Reverts() public {
        vm.startPrank(owner);
        vm.expectRevert(Presale.InvalidTime.selector);
        presale.setSaleTimes(uint64(block.timestamp - 1), endAt);
        vm.expectRevert(Presale.InvalidTime.selector);
        presale.setSaleTimes(startAt, startAt);
        vm.expectRevert(Presale.InvalidTime.selector);
        presale.setSaleTimes(startAt, claimAt + 1);
        vm.stopPrank();
    }

    function test_SetSaleTimes_AfterStartOnlyEndCanMove() public {
        _warpToStart();
        vm.startPrank(owner);
        vm.expectRevert(Presale.SaleAlreadyStarted.selector);
        presale.setSaleTimes(startAt + 1, endAt);
        presale.setSaleTimes(startAt, endAt + 12 hours);
        assertEq(presale.endTime(), endAt + 12 hours);
        vm.expectRevert(Presale.InvalidTime.selector);
        presale.setSaleTimes(startAt, uint64(block.timestamp));
        vm.warp(endAt + 12 hours);
        vm.expectRevert(Presale.SaleEnded.selector);
        presale.setSaleTimes(startAt, endAt + 13 hours);
        vm.stopPrank();
    }

    function test_SetClaimStartTime() public {
        vm.expectEmit(address(presale));
        emit Presale.ClaimStartTimeUpdated(claimAt + 10 days);
        vm.prank(owner);
        presale.setClaimStartTime(claimAt + 10 days);
        assertEq(presale.claimStartTime(), claimAt + 10 days);
    }

    function test_SetClaimStartTime_Reverts() public {
        vm.startPrank(owner);
        vm.expectRevert(Presale.InvalidTime.selector);
        presale.setClaimStartTime(endAt - 1);
        vm.stopPrank();

        Presale p = new Presale(IERC20(address(token)), treasury, owner, Presale.FundsMode.Direct);
        vm.prank(owner);
        vm.expectRevert(Presale.InvalidTime.selector);
        p.setClaimStartTime(claimAt);

        _warpToClaim();
        vm.prank(owner);
        vm.expectRevert(Presale.ClaimAlreadyStarted.selector);
        presale.setClaimStartTime(claimAt + 1 days);
    }

    function test_SetClaimStartTime_MustBeInFuture() public {
        vm.warp(endAt);
        vm.prank(owner);
        vm.expectRevert(Presale.InvalidTime.selector);
        presale.setClaimStartTime(endAt);
    }

    // ---- Limites, caps, vesting, parrainage ----

    function test_SetPurchaseLimits() public {
        vm.startPrank(owner);
        vm.expectEmit(address(presale));
        emit Presale.PurchaseLimitsUpdated(5 ether, 50 ether);
        presale.setPurchaseLimits(5 ether, 50 ether);
        assertEq(presale.minPurchaseUsd(), 5 ether);
        assertEq(presale.maxPurchasePerWallet(), 50 ether);
        vm.expectRevert(Presale.InvalidLimits.selector);
        presale.setPurchaseLimits(0, 50 ether);
        vm.expectRevert(Presale.InvalidLimits.selector);
        presale.setPurchaseLimits(51 ether, 50 ether);
        vm.stopPrank();
    }

    function test_SetCaps() public {
        vm.startPrank(owner);
        vm.expectEmit(address(presale));
        emit Presale.CapsUpdated(1 ether, 2 ether);
        presale.setCaps(1 ether, 2 ether);
        vm.expectRevert(Presale.InvalidCaps.selector);
        presale.setCaps(0, 0);
        vm.expectRevert(Presale.InvalidCaps.selector);
        presale.setCaps(3 ether, 2 ether);
        presale.setCaps(PresaleConfig.SOFT_CAP_USD, PresaleConfig.HARD_CAP_USD);
        vm.stopPrank();

        _warpToStart();
        _buy18(presale, alice, 1_000, address(0));
        vm.startPrank(owner);
        vm.expectRevert(Presale.SoftCapLocked.selector);
        presale.setCaps(1 ether, PresaleConfig.HARD_CAP_USD);
        vm.expectRevert(Presale.InvalidCaps.selector);
        presale.setCaps(PresaleConfig.SOFT_CAP_USD, 999 ether);
        presale.setCaps(PresaleConfig.SOFT_CAP_USD, 200_000 ether);
        vm.stopPrank();
        assertEq(presale.hardCap(), 200_000 ether);
    }

    function test_SetVesting() public {
        vm.startPrank(owner);
        vm.expectEmit(address(presale));
        emit Presale.VestingUpdated(1_000, 1 days, 10 days);
        presale.setVesting(1_000, 1 days, 10 days);
        assertEq(presale.tgeUnlockBps(), 1_000);
        assertEq(presale.cliffDuration(), 1 days);
        assertEq(presale.vestingDuration(), 10 days);

        uint64 max = presale.MAX_VESTING_PERIOD();
        vm.expectRevert(Presale.InvalidVesting.selector);
        presale.setVesting(10_001, 0, 0);
        vm.expectRevert(Presale.InvalidVesting.selector);
        presale.setVesting(0, max + 1, 0);
        vm.expectRevert(Presale.InvalidVesting.selector);
        presale.setVesting(0, 0, max + 1);
        vm.stopPrank();

        _warpToStart();
        vm.prank(owner);
        vm.expectRevert(Presale.VestingLocked.selector);
        presale.setVesting(1_000, 1 days, 10 days);
    }

    function test_SetReferralConfig() public {
        vm.startPrank(owner);
        vm.expectEmit(address(presale));
        emit Presale.ReferralConfigUpdated(2_000, 0);
        presale.setReferralConfig(2_000, 0);
        assertEq(presale.referralBonusBps(), 2_000);
        assertEq(presale.refereeBonusBps(), 0);
        vm.expectRevert(Presale.InvalidReferralConfig.selector);
        presale.setReferralConfig(2_001, 0);
        vm.expectRevert(Presale.InvalidReferralConfig.selector);
        presale.setReferralConfig(0, 2_001);
        vm.stopPrank();
    }

    // ---- Stablecoins, trésorerie, oracle ----

    function test_SetAcceptedStablecoin() public {
        MockERC20 usdc = new MockERC20("USD Coin", "USDC", 6);
        vm.startPrank(owner);
        vm.expectEmit(address(presale));
        emit Presale.StablecoinUpdated(address(usdc), true, 6);
        presale.setAcceptedStablecoin(address(usdc), true);
        assertTrue(presale.acceptedStablecoins(address(usdc)));
        assertEq(presale.stablecoinDecimals(address(usdc)), 6);

        vm.expectEmit(address(presale));
        emit Presale.StablecoinUpdated(address(usdc), false, 6);
        presale.setAcceptedStablecoin(address(usdc), false);
        assertFalse(presale.acceptedStablecoins(address(usdc)));
        vm.stopPrank();
    }

    function test_SetAcceptedStablecoin_Reverts() public {
        MockERC20 weird = new MockERC20("Weird", "W", 24);
        vm.startPrank(owner);
        vm.expectRevert(Presale.InvalidStablecoin.selector);
        presale.setAcceptedStablecoin(address(0), true);
        vm.expectRevert(Presale.InvalidStablecoin.selector);
        presale.setAcceptedStablecoin(address(token), true);
        vm.expectRevert(Presale.InvalidStablecoin.selector);
        presale.setAcceptedStablecoin(address(weird), true);
        vm.stopPrank();
    }

    function test_SetTreasury() public {
        vm.startPrank(owner);
        vm.expectEmit(address(presale));
        emit Presale.TreasuryUpdated(treasury, bob);
        presale.setTreasury(bob);
        assertEq(presale.treasury(), bob);
        vm.expectRevert(Presale.ZeroAddress.selector);
        presale.setTreasury(address(0));
        vm.stopPrank();
    }

    function test_SetPriceFeed() public {
        MockV3Aggregator bad = new MockV3Aggregator(19, 1);
        vm.startPrank(owner);
        vm.expectRevert(Presale.InvalidPriceFeed.selector);
        presale.setPriceFeed(address(bad), 1 hours);
        vm.expectRevert(Presale.InvalidPriceFeed.selector);
        presale.setPriceFeed(address(feed), 0);
        vm.expectRevert(Presale.InvalidPriceFeed.selector);
        presale.setPriceFeed(address(feed), 2 days + 1);

        vm.expectEmit(address(presale));
        emit Presale.PriceFeedUpdated(address(0), 0);
        presale.setPriceFeed(address(0), 0);
        assertEq(address(presale.priceFeed()), address(0));
        assertEq(presale.priceFeedDecimals(), 0);

        presale.setPriceFeed(address(feed), 30 minutes);
        assertEq(presale.priceFeedDecimals(), 8);
        assertEq(presale.maxPriceAge(), 30 minutes);
        vm.stopPrank();
    }

    function test_PauseUnpause() public {
        _warpToStart();
        vm.prank(owner);
        presale.pause();
        assertTrue(presale.paused());
        assertFalse(presale.isActive());

        deal(address(usdt18), alice, 100 ether);
        vm.startPrank(alice);
        usdt18.approve(address(presale), 100 ether);
        vm.expectRevert(Pausable.EnforcedPause.selector);
        presale.buyWithStablecoin(address(usdt18), 100 ether, address(0), 0);
        vm.deal(alice, 1 ether);
        vm.expectRevert(Pausable.EnforcedPause.selector);
        presale.buyWithNative{value: 1 ether}(address(0), 0);
        vm.stopPrank();

        vm.prank(owner);
        presale.unpause();
        assertTrue(presale.isActive());
        _buy18(presale, alice, 100, address(0));
    }

    // =============================================================================================
    // Achats en stablecoin
    // =============================================================================================

    function test_Buy_Simple18Decimals() public {
        _warpToStart();
        deal(address(usdt18), alice, 100 ether);
        vm.startPrank(alice);
        usdt18.approve(address(presale), 100 ether);
        vm.expectEmit(address(presale));
        emit Presale.TokensPurchased(alice, address(usdt18), 100 ether, 100 ether, 11_000 ether, 0, address(0));
        uint256 tokens = presale.buyWithStablecoin(address(usdt18), 100 ether, address(0), 11_000 ether);
        vm.stopPrank();

        assertEq(tokens, 11_000 ether); // 10 000 de base + 10 % de bonus
        assertEq(presale.purchasedTokens(alice), 11_000 ether);
        assertEq(presale.contributedUsd(alice), 100 ether);
        assertEq(presale.totalRaisedUsd(), 100 ether);
        assertEq(presale.totalTokensSold(), 11_000 ether);
        assertEq(presale.getStage(0).tokensSold, 11_000 ether);
        assertEq(usdt18.balanceOf(treasury), 100 ether);
        assertEq(usdt18.balanceOf(address(presale)), 0);
        assertEq(token.balanceOf(alice), 0); // aucun jeton envoyé avant le claim
    }

    function test_Buy_SixDecimalsNonStandardUsdt() public {
        _warpToStart();
        uint256 tokens = _buy6(presale, alice, 100, address(0));
        assertEq(tokens, 11_000 ether);
        assertEq(presale.contributedUsd(alice), 100 ether);
        assertEq(usdt6.balanceOf(treasury), 100e6);
    }

    function test_Buy_SixAndEighteenDecimalsGiveSameResult() public {
        _warpToStart();
        uint256 a = _buy6(presale, alice, 1_234, address(0));
        uint256 b = _buy18(presale, bob, 1_234, address(0));
        assertEq(a, b);
        assertEq(presale.contributedUsd(alice), presale.contributedUsd(bob));
    }

    function test_Buy_AtMinimum() public {
        _warpToStart();
        assertEq(_buy18(presale, alice, 10, address(0)), 1_100 ether);
    }

    function test_Buy_AtMaximum() public {
        _warpToStart();
        assertEq(_buy18(presale, alice, 10_000, address(0)), 1_100_000 ether);
        assertEq(presale.contributedUsd(alice), 10_000 ether);
    }

    function test_Buy_RevertBelowMinimum() public {
        _warpToStart();
        _expectBuy18Revert(presale, alice, 9, address(0), abi.encodeWithSelector(Presale.BelowMinimumPurchase.selector, 9 ether, 10 ether));
    }

    function test_Buy_RevertAboveWalletLimit() public {
        _warpToStart();
        _buy18(presale, alice, 10_000, address(0));
        _expectBuy18Revert(presale, alice, 10, address(0), abi.encodeWithSelector(Presale.ExceedsWalletLimit.selector, 10_010 ether, 10_000 ether));
    }

    function test_Buy_WalletLimitIsAcrossCurrencies() public {
        _warpToStart();
        _buy6(presale, alice, 9_000, address(0));
        _expectBuy18Revert(presale, alice, 1_500, address(0), abi.encodeWithSelector(Presale.ExceedsWalletLimit.selector, 10_500 ether, 10_000 ether));
    }

    function test_Buy_RevertAboveHardCap() public {
        vm.prank(owner);
        presale.setCaps(1_000 ether, 15_000 ether);
        _warpToStart();
        _buy18(presale, alice, 10_000, address(0));
        _expectBuy18Revert(presale, bob, 6_000, address(0), abi.encodeWithSelector(Presale.ExceedsHardCap.selector, 16_000 ether, 15_000 ether));
        _buy18(presale, bob, 5_000, address(0));
        assertEq(presale.totalRaisedUsd(), 15_000 ether);
    }

    function test_Buy_RevertBeforeStart() public {
        _expectBuy18Revert(presale, alice, 100, address(0), abi.encodeWithSelector(Presale.SaleNotStarted.selector));
    }

    function test_Buy_RevertWhenNotConfigured() public {
        Presale p = new Presale(IERC20(address(token)), treasury, owner, Presale.FundsMode.Direct);
        vm.prank(owner);
        p.setAcceptedStablecoin(address(usdt18), true);
        _expectBuy18Revert(p, alice, 100, address(0), abi.encodeWithSelector(Presale.SaleNotStarted.selector));
    }

    function test_Buy_RevertAfterEnd() public {
        vm.warp(endAt);
        assertTrue(presale.hasEnded());
        _expectBuy18Revert(presale, alice, 100, address(0), abi.encodeWithSelector(Presale.SaleEnded.selector));
    }

    function test_Buy_RevertStablecoinNotAccepted() public {
        _warpToStart();
        MockERC20 usdc = new MockERC20("USD Coin", "USDC", 6);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(Presale.StablecoinNotAccepted.selector, address(usdc)));
        presale.buyWithStablecoin(address(usdc), 100e6, address(0), 0);
    }

    function test_Buy_RevertSlippage() public {
        _warpToStart();
        deal(address(usdt18), alice, 100 ether);
        vm.startPrank(alice);
        usdt18.approve(address(presale), 100 ether);
        vm.expectRevert(abi.encodeWithSelector(Presale.SlippageExceeded.selector, 11_000 ether, 11_001 ether));
        presale.buyWithStablecoin(address(usdt18), 100 ether, address(0), 11_001 ether);
        vm.stopPrank();
    }

    function test_Buy_RevertWithoutApproval() public {
        _warpToStart();
        deal(address(usdt18), alice, 100 ether);
        vm.prank(alice);
        vm.expectRevert();
        presale.buyWithStablecoin(address(usdt18), 100 ether, address(0), 0);
    }

    function test_Buy_RevertZeroTokens() public {
        // Prix énorme : un achat minimal ne donne aucun jeton entier en unités de base.
        Presale p = new Presale(IERC20(address(token)), treasury, owner, Presale.FundsMode.Direct);
        Presale.StageConfig[] memory cfg = new Presale.StageConfig[](1);
        cfg[0] = Presale.StageConfig(type(uint128).max, 1 ether, 0);
        vm.startPrank(owner);
        p.setStages(cfg);
        p.setSaleTimes(startAt, endAt);
        p.setPurchaseLimits(1, 1 ether);
        p.setCaps(0, 1 ether);
        p.setAcceptedStablecoin(address(usdt18), true);
        vm.stopPrank();
        _warpToStart();

        deal(address(usdt18), alice, 1);
        vm.startPrank(alice);
        usdt18.approve(address(p), 1);
        vm.expectRevert(Presale.ZeroTokens.selector);
        p.buyWithStablecoin(address(usdt18), 1, address(0), 0);
        vm.stopPrank();
    }

    function test_Buy_RemovedStablecoinRejected() public {
        _warpToStart();
        vm.prank(owner);
        presale.setAcceptedStablecoin(address(usdt18), false);
        _expectBuy18Revert(presale, alice, 100, address(0), abi.encodeWithSelector(Presale.StablecoinNotAccepted.selector, address(usdt18)));
    }

    // ---- Passage d'étape ----

    function test_Buy_CrossesTwoStages() public {
        _raiseLimits(presale);
        _warpToStart();

        // Référence indépendante : étape 1 (0,01 $, +10 %) puis étape 2 (0,015 $, +7 %).
        uint256 usd = 400_000 ether;
        uint256 base1 = uint256(40_000_000 ether) * 10_000 / 11_000;
        uint256 bonus1 = base1 * 1_000 / 10_000;
        uint256 cost1 = (base1 * 0.01 ether + 1e18 - 1) / 1e18;
        uint256 base2 = (usd - cost1) * 1e18 / 0.015 ether;
        uint256 bonus2 = base2 * 700 / 10_000;
        uint256 expected = base1 + bonus1 + base2 + bonus2;

        (uint256 quoted, uint256 quotedBonus) = presale.quoteTokens(address(usdt18), usd);
        assertEq(quoted, expected);
        assertEq(quotedBonus, bonus1 + bonus2);

        vm.expectEmit(address(presale));
        emit Presale.StageAdvanced(0, 1);
        uint256 tokens = _buy18(presale, alice, 400_000, address(0));

        assertEq(tokens, expected);
        assertEq(presale.currentStage(), 1);
        assertEq(presale.getStage(0).tokensSold, base1 + bonus1);
        assertLe(presale.getStage(0).tokensSold, 40_000_000 ether);
        assertEq(presale.getStage(1).tokensSold, base2 + bonus2);
        assertEq(presale.totalRaisedUsd(), usd);
    }

    function test_Buy_ExactStageFillAdvancesStage() public {
        Presale p = _deploySmallSale(1 ether, 1_000 ether, 0, 2);
        _warpToStart();
        assertEq(_buy18(p, alice, 1_000, address(0)), 1_000 ether);
        assertEq(p.currentStage(), 1);
        assertEq(p.getStage(0).tokensSold, 1_000 ether);
        assertEq(p.getStage(1).tokensSold, 0);
    }

    function test_Buy_SellsOutWholeSale() public {
        Presale p = _deploySmallSale(1 ether, 1_000 ether, 0, 2);
        _warpToStart();
        _buy18(p, alice, 1_500, address(0));
        _buy18(p, bob, 500, address(0));
        assertEq(p.currentStage(), 2);
        assertTrue(p.hasEnded());
        assertEq(p.remainingTokens(), 0);
        _expectBuy18Revert(p, carol, 10, address(0), abi.encodeWithSelector(Presale.SaleSoldOut.selector));
    }

    function test_Buy_RevertInsufficientSupply() public {
        Presale p = _deploySmallSale(1 ether, 1_000 ether, 0, 2);
        _warpToStart();
        _expectBuy18Revert(p, alice, 2_001, address(0), abi.encodeWithSelector(Presale.InsufficientSaleSupply.selector, 1 ether));
        vm.expectRevert(abi.encodeWithSelector(Presale.InsufficientSaleSupply.selector, 1 ether));
        p.quoteTokens(address(usdt18), 2_001 ether);
    }

    function test_Buy_DustStageIsSkipped() public {
        // Le stock de l'étape 0 n'est pas un multiple du multiplicateur bonus : un reliquat infime reste invendu
        // et l'achat suivant passe directement à l'étape 1.
        Presale p = _deploySmallSale(1 ether, 1_000 ether + 1, 1_000, 2);
        _warpToStart();
        _buy18(p, alice, 909, address(0)); // 909 de base + 90,9 de bonus = 999,9
        uint256 left = p.getStage(0).tokensAvailable - p.getStage(0).tokensSold;
        assertGt(left, 0);
        _buy18(p, bob, 10, address(0));
        assertEq(p.currentStage(), 1);
        assertGt(p.getStage(1).tokensSold, 0);
    }

    // =============================================================================================
    // Parrainage
    // =============================================================================================

    function test_Referral_RewardsBothParties() public {
        _warpToStart();
        _buy18(presale, alice, 100, address(0));

        vm.expectEmit(address(presale));
        emit Presale.ReferrerSet(bob, alice);
        vm.expectEmit(address(presale));
        emit Presale.ReferralRewarded(alice, bob, 500 ether);
        uint256 tokens = _buy18(presale, bob, 100, alice);

        assertEq(tokens, 11_200 ether); // 10 000 + 10 % étape + 2 % filleul
        assertEq(presale.purchasedTokens(alice), 11_500 ether); // 11 000 + 5 % de 10 000
        assertEq(presale.referralRewards(alice), 500 ether);
        assertEq(presale.referralCount(alice), 1);
        assertEq(presale.referrerOf(bob), alice);
        assertEq(presale.totalTokensSold(), 11_000 ether + 11_200 ether + 500 ether);
        assertEq(presale.getStage(0).tokensSold, presale.totalTokensSold());
    }

    function test_Referral_SelfReferralIgnored() public {
        _warpToStart();
        assertEq(_buy18(presale, alice, 100, alice), 11_000 ether);
        assertEq(presale.referrerOf(alice), address(0));
    }

    function test_Referral_NonBuyerReferrerIgnored() public {
        _warpToStart();
        assertEq(_buy18(presale, bob, 100, carol), 11_000 ether);
        assertEq(presale.referrerOf(bob), address(0));
        assertEq(presale.purchasedTokens(carol), 0);
    }

    function test_Referral_IsStickyAfterFirstPurchase() public {
        _warpToStart();
        _buy18(presale, alice, 100, address(0));
        _buy18(presale, carol, 100, address(0));
        _buy18(presale, bob, 100, alice);
        // Deuxième achat avec un autre parrain : le parrain initial reste.
        assertEq(_buy18(presale, bob, 100, carol), 11_200 ether);
        assertEq(presale.referralRewards(alice), 1_000 ether);
        assertEq(presale.referralRewards(carol), 0);
        assertEq(presale.referralCount(alice), 1);
    }

    function test_Referral_CannotBeAddedAfterFirstPurchase() public {
        _warpToStart();
        _buy18(presale, alice, 100, address(0));
        _buy18(presale, bob, 100, address(0));
        assertEq(_buy18(presale, bob, 100, alice), 11_000 ether);
        assertEq(presale.referrerOf(bob), address(0));
    }

    function test_Referral_ZeroBpsRecordsLinkWithoutReward() public {
        vm.prank(owner);
        presale.setReferralConfig(0, 0);
        _warpToStart();
        _buy18(presale, alice, 100, address(0));
        assertEq(_buy18(presale, bob, 100, alice), 11_000 ether);
        assertEq(presale.referrerOf(bob), alice);
        assertEq(presale.referralRewards(alice), 0);
    }

    function test_PreviewPurchase_WithReferral() public {
        _warpToStart();
        _buy18(presale, alice, 100, address(0));
        Presale.Quote memory q = presale.previewPurchase(bob, address(usdt18), 100 ether, alice);
        assertEq(q.usdAmount, 100 ether);
        assertEq(q.baseTokens, 10_000 ether);
        assertEq(q.stageBonusTokens, 1_000 ether);
        assertEq(q.referralBonusTokens, 200 ether);
        assertEq(q.buyerTokens, 11_200 ether);
        assertEq(q.referrerReward, 500 ether);
        assertEq(q.unfilledUsd, 0);
        assertEq(q.startStage, 0);
        assertEq(q.endStage, 0);
        assertEq(q.referrer, alice);
        assertEq(_buy18(presale, bob, 100, alice), q.buyerTokens);
    }

    // =============================================================================================
    // Achats en monnaie native (oracle Chainlink)
    // =============================================================================================

    function test_BuyNative() public {
        _warpToStart();
        assertEq(presale.nativeToUsd(1 ether), 600 ether);
        Presale.Quote memory q = presale.previewPurchase(alice, address(0), 1 ether, address(0));
        assertEq(q.buyerTokens, 66_000 ether);

        vm.deal(alice, 1 ether);
        vm.expectEmit(address(presale));
        emit Presale.TokensPurchased(alice, address(0), 1 ether, 600 ether, 66_000 ether, 0, address(0));
        vm.prank(alice);
        uint256 tokens = presale.buyWithNative{value: 1 ether}(address(0), 66_000 ether);

        assertEq(tokens, 66_000 ether);
        assertEq(treasury.balance, 1 ether);
        assertEq(address(presale).balance, 0);
        assertEq(presale.contributedUsd(alice), 600 ether);
    }

    function test_BuyNative_RevertSlippage() public {
        _warpToStart();
        vm.deal(alice, 1 ether);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(Presale.SlippageExceeded.selector, 66_000 ether, 70_000 ether));
        presale.buyWithNative{value: 1 ether}(address(0), 70_000 ether);
    }

    function test_BuyNative_RevertDisabled() public {
        _warpToStart();
        vm.prank(owner);
        presale.setPriceFeed(address(0), 0);
        vm.expectRevert(Presale.NativePaymentDisabled.selector);
        _buyNative(presale, alice, 1 ether, address(0));
        vm.expectRevert(Presale.NativePaymentDisabled.selector);
        presale.nativeToUsd(1 ether);
    }

    function test_BuyNative_RevertStalePrice() public {
        _warpToStart();
        vm.warp(block.timestamp + 1 hours + 1);
        vm.expectRevert(abi.encodeWithSelector(Presale.StaleOraclePrice.selector, uint256(startAt)));
        _buyNative(presale, alice, 1 ether, address(0));

        feed.setUpdatedAt(0);
        vm.expectRevert(abi.encodeWithSelector(Presale.StaleOraclePrice.selector, 0));
        presale.nativeToUsd(1 ether);

        feed.setUpdatedAt(block.timestamp + 1);
        vm.expectRevert(abi.encodeWithSelector(Presale.StaleOraclePrice.selector, block.timestamp + 1));
        presale.nativeToUsd(1 ether);
    }

    function test_BuyNative_RevertInvalidPrice() public {
        _warpToStart();
        feed.setAnswer(0);
        vm.expectRevert(Presale.InvalidOraclePrice.selector);
        _buyNative(presale, alice, 1 ether, address(0));
        feed.setAnswer(-1);
        vm.expectRevert(Presale.InvalidOraclePrice.selector);
        presale.nativeToUsd(1 ether);
    }

    function test_BuyNative_RevertTreasuryRejects() public {
        RejectingReceiver rejecting = new RejectingReceiver();
        vm.prank(owner);
        presale.setTreasury(address(rejecting));
        _warpToStart();
        vm.expectRevert(Presale.NativeTransferFailed.selector);
        _buyNative(presale, alice, 1 ether, address(0));
    }

    function test_BuyNative_BelowMinimum() public {
        _warpToStart();
        // 0,01 BNB = 6 $ < 10 $
        vm.expectRevert(abi.encodeWithSelector(Presale.BelowMinimumPurchase.selector, 6 ether, 10 ether));
        _buyNative(presale, alice, 0.01 ether, address(0));
    }

    // =============================================================================================
    // Réclamation et vesting (20 % au TGE, cliff 30 j, 180 j linéaires)
    // =============================================================================================

    function test_Claim_RevertBeforeTge() public {
        _warpToStart();
        _buy18(presale, alice, 100, address(0));
        vm.warp(claimAt - 1);
        assertEq(presale.claimableOf(alice), 0);
        vm.prank(alice);
        vm.expectRevert(Presale.ClaimNotStarted.selector);
        presale.claim();
    }

    function test_Claim_RevertWhenClaimTimeUnset() public {
        Presale p = new Presale(IERC20(address(token)), treasury, owner, Presale.FundsMode.Direct);
        vm.prank(alice);
        vm.expectRevert(Presale.ClaimNotStarted.selector);
        p.claim();
        assertEq(p.vestedAmountAt(100 ether, block.timestamp), 0);
    }

    function test_Claim_AtTge() public {
        _warpToStart();
        _buy18(presale, alice, 100, address(0));
        _warpToClaim();

        assertEq(presale.vestedOf(alice), 2_200 ether);
        assertEq(presale.claimableOf(alice), 2_200 ether);
        vm.expectEmit(address(presale));
        emit Presale.TokensClaimed(alice, 2_200 ether);
        vm.prank(alice);
        presale.claim();
        assertEq(token.balanceOf(alice), 2_200 ether);
        assertEq(presale.claimedTokens(alice), 2_200 ether);
        assertEq(presale.totalTokensClaimed(), 2_200 ether);

        vm.prank(alice);
        vm.expectRevert(Presale.NothingToClaim.selector);
        presale.claim();
    }

    function test_Claim_DuringCliffOnlyTgePart() public {
        _warpToStart();
        _buy18(presale, alice, 100, address(0));
        vm.warp(claimAt + 30 days - 1);
        assertEq(presale.vestedOf(alice), 2_200 ether);
    }

    function test_Claim_LinearVesting() public {
        _warpToStart();
        _buy18(presale, alice, 100, address(0));

        vm.warp(claimAt + 30 days + 90 days);
        assertEq(presale.vestedOf(alice), 6_600 ether); // 2 200 + 8 800 × 50 %
        vm.prank(alice);
        presale.claim();
        assertEq(token.balanceOf(alice), 6_600 ether);

        vm.warp(claimAt + 30 days + 135 days);
        assertEq(presale.claimableOf(alice), 2_200 ether); // 8 800 × 25 %
        vm.prank(alice);
        presale.claim();
        assertEq(token.balanceOf(alice), 8_800 ether);
    }

    function test_Claim_AfterVestingEnds() public {
        _warpToStart();
        _buy18(presale, alice, 100, address(0));
        vm.warp(claimAt + 30 days + 180 days);
        assertEq(presale.vestedOf(alice), 11_000 ether);
        vm.warp(claimAt + 1_000 days);
        vm.prank(alice);
        presale.claim();
        assertEq(token.balanceOf(alice), 11_000 ether);
        assertEq(presale.claimableOf(alice), 0);
    }

    function test_Claim_NoVestingFullUnlockAfterCliff() public {
        vm.prank(owner);
        presale.setVesting(0, 7 days, 0);
        _warpToStart();
        _buy18(presale, alice, 100, address(0));
        _warpToClaim();
        assertEq(presale.vestedOf(alice), 0);
        vm.warp(claimAt + 7 days);
        assertEq(presale.vestedOf(alice), 11_000 ether);
    }

    function test_Claim_NothingForNonBuyer() public {
        _warpToClaim();
        vm.prank(carol);
        vm.expectRevert(Presale.NothingToClaim.selector);
        presale.claim();
    }

    function test_Claim_RevertInsufficientTokenBalance() public {
        Presale p = new Presale(IERC20(address(token)), treasury, owner, Presale.FundsMode.Direct);
        vm.startPrank(owner);
        p.setStages(PresaleConfig.defaultStages());
        p.setSaleTimes(startAt, endAt);
        p.setClaimStartTime(claimAt);
        p.setPurchaseLimits(10 ether, 10_000 ether);
        p.setCaps(0, 100_000 ether);
        p.setVesting(2_000, 0, 0);
        p.setAcceptedStablecoin(address(usdt18), true);
        vm.stopPrank();
        _warpToStart();
        _buy18(p, alice, 100, address(0));
        assertEq(p.tokenDeficit(), 11_000 ether);
        _warpToClaim();
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(Presale.InsufficientSaleTokenBalance.selector, 0, 11_000 ether));
        p.claim();
    }

    function test_Claim_NotAffectedByPause() public {
        _warpToStart();
        _buy18(presale, alice, 100, address(0));
        vm.prank(owner);
        presale.pause();
        _warpToClaim();
        vm.prank(alice);
        presale.claim();
        assertEq(token.balanceOf(alice), 2_200 ether);
    }

    function test_ReferrerRewardsAreVestedAndClaimable() public {
        _warpToStart();
        _buy18(presale, alice, 100, address(0));
        _buy18(presale, bob, 100, alice);
        vm.warp(claimAt + 365 days);
        vm.prank(alice);
        presale.claim();
        assertEq(token.balanceOf(alice), 11_500 ether);
    }

    // =============================================================================================
    // Dépôt, retrait des invendus, récupération
    // =============================================================================================

    function test_DepositSaleTokens() public {
        vm.startPrank(owner);
        token.approve(address(presale), 1 ether);
        vm.expectEmit(address(presale));
        emit Presale.SaleTokensDeposited(owner, 1 ether);
        presale.depositSaleTokens(1 ether);
        vm.expectRevert(Presale.ZeroAmount.selector);
        presale.depositSaleTokens(0);
        vm.stopPrank();
        assertEq(presale.totalTokensDeposited(), ALLOCATION + 1 ether);
    }

    function test_WithdrawUnsold_RevertBeforeEnd() public {
        _warpToStart();
        vm.startPrank(owner);
        vm.expectRevert(Presale.SaleNotEnded.selector);
        presale.withdrawUnsoldTokens(owner);
        vm.expectRevert(Presale.ZeroAddress.selector);
        presale.withdrawUnsoldTokens(address(0));
        vm.stopPrank();
    }

    function test_WithdrawUnsold_KeepsBuyerTokens() public {
        _warpToStart();
        _buy18(presale, alice, 100, address(0));
        vm.warp(endAt);

        uint256 ownerBefore = token.balanceOf(owner);
        vm.expectEmit(address(presale));
        emit Presale.UnsoldTokensWithdrawn(owner, ALLOCATION - 11_000 ether);
        vm.prank(owner);
        presale.withdrawUnsoldTokens(owner);
        assertEq(token.balanceOf(owner) - ownerBefore, ALLOCATION - 11_000 ether);
        assertEq(token.balanceOf(address(presale)), 11_000 ether);
        assertEq(presale.tokensReserved(), 11_000 ether);
        assertEq(presale.tokenDeficit(), 0);

        vm.prank(owner);
        vm.expectRevert(Presale.NothingToWithdraw.selector);
        presale.withdrawUnsoldTokens(owner);

        vm.warp(claimAt + 1_000 days);
        vm.prank(alice);
        presale.claim();
        assertEq(token.balanceOf(alice), 11_000 ether);
        assertEq(token.balanceOf(address(presale)), 0);
    }

    function test_RecoverERC20() public {
        MockERC20 stray = new MockERC20("Stray", "STR", 18);
        stray.mint(address(presale), 5 ether);
        vm.startPrank(owner);
        vm.expectEmit(address(presale));
        emit Presale.ERC20Recovered(address(stray), owner, 5 ether);
        presale.recoverERC20(address(stray), 5 ether);
        assertEq(stray.balanceOf(owner), 5 ether);

        vm.expectRevert(Presale.CannotRecoverSaleToken.selector);
        presale.recoverERC20(address(token), 1);
        vm.expectRevert(abi.encodeWithSelector(Presale.InsufficientRecoverableBalance.selector, 0));
        presale.recoverERC20(address(stray), 0);
        vm.expectRevert(abi.encodeWithSelector(Presale.InsufficientRecoverableBalance.selector, 0));
        presale.recoverERC20(address(stray), 1);
        vm.stopPrank();
    }

    function test_WithdrawRaisedFunds_RevertInDirectMode() public {
        vm.prank(owner);
        vm.expectRevert(Presale.NotEscrowMode.selector);
        presale.withdrawRaisedFunds(address(usdt18));
    }

    function test_Refund_RevertInDirectMode() public {
        _warpToStart();
        _buy18(presale, alice, 100, address(0));
        vm.warp(endAt);
        assertFalse(presale.refundsEnabled());
        vm.prank(alice);
        vm.expectRevert(Presale.RefundsNotAvailable.selector);
        presale.refund(address(usdt18));
    }

    // =============================================================================================
    // Vues
    // =============================================================================================

    function test_QuoteTokens() public view {
        (uint256 tokens, uint256 bonus) = presale.quoteTokens(address(usdt18), 100 ether);
        assertEq(tokens, 11_000 ether);
        assertEq(bonus, 1_000 ether);
        (tokens, bonus) = presale.quoteTokens(address(usdt6), 100e6);
        assertEq(tokens, 11_000 ether);
    }

    function test_QuoteTokens_RevertUnknownCoin() public {
        vm.expectRevert(abi.encodeWithSelector(Presale.StablecoinNotAccepted.selector, address(0xBEEF)));
        presale.quoteTokens(address(0xBEEF), 1);
    }

    function test_GetStage_RevertInvalidIndex() public {
        vm.expectRevert(Presale.InvalidStageIndex.selector);
        presale.getStage(5);
    }

    function test_SaleInfo() public {
        _warpToStart();
        _buy18(presale, alice, 100, address(0));
        Presale.SaleInfo memory i = presale.saleInfo();
        assertEq(i.saleToken, address(token));
        assertEq(i.treasury, treasury);
        assertEq(uint8(i.fundsMode), 0);
        assertEq(i.startTime, startAt);
        assertEq(i.endTime, endAt);
        assertEq(i.claimStartTime, claimAt);
        assertEq(i.currentStage, 0);
        assertEq(i.stageCount, 5);
        assertEq(i.currentPrice, 0.01 ether);
        assertEq(i.minPurchaseUsd, 10 ether);
        assertEq(i.maxPurchasePerWallet, 10_000 ether);
        assertEq(i.softCap, 100_000 ether);
        assertEq(i.hardCap, 500_000 ether);
        assertEq(i.totalRaisedUsd, 100 ether);
        assertEq(i.totalTokensSold, 11_000 ether);
        assertEq(i.totalTokensClaimed, 0);
        assertEq(i.tokenBalance, ALLOCATION);
        assertEq(i.remainingTokens, ALLOCATION - 11_000 ether);
        assertEq(i.tgeUnlockBps, 2_000);
        assertEq(i.cliffDuration, 30 days);
        assertEq(i.vestingDuration, 180 days);
        assertEq(i.referralBonusBps, 500);
        assertEq(i.refereeBonusBps, 200);
        assertEq(i.priceFeed, address(feed));
        assertFalse(i.paused);
        assertTrue(i.active);
        assertFalse(i.ended);
        assertFalse(i.refundsEnabled);
    }

    function test_GetUserInfo() public {
        _warpToStart();
        _buy18(presale, alice, 100, address(0));
        _buy18(presale, bob, 100, alice);
        _warpToClaim();
        Presale.UserInfo memory u = presale.getUserInfo(alice);
        assertEq(u.purchasedTokens, 11_500 ether);
        assertEq(u.claimedTokens, 0);
        assertEq(u.claimableTokens, 2_300 ether);
        assertEq(u.vestedTokens, 2_300 ether);
        assertEq(u.contributedUsd, 100 ether);
        assertEq(u.referrer, address(0));
        assertEq(u.referralCount, 1);
        assertEq(u.referralRewards, 500 ether);
        assertEq(presale.getUserInfo(bob).referrer, alice);
    }

    function test_IsActiveLifecycle() public {
        assertFalse(presale.isActive());
        assertFalse(presale.hasEnded());
        _warpToStart();
        assertTrue(presale.isActive());
        vm.warp(endAt);
        assertFalse(presale.isActive());
        assertTrue(presale.hasEnded());
    }

    // =============================================================================================
    // Réentrance
    // =============================================================================================

    function test_Reentrancy_BuyDuringTransferFromBlocked() public {
        ReentrantToken evil = new ReentrantToken();
        vm.prank(owner);
        presale.setAcceptedStablecoin(address(evil), true);
        _warpToStart();

        evil.mint(alice, 1_000 ether);
        vm.prank(alice);
        evil.approve(address(presale), type(uint256).max);
        evil.arm(
            address(presale),
            abi.encodeCall(Presale.buyWithStablecoin, (address(evil), 100 ether, address(0), 0))
        );
        vm.prank(alice);
        vm.expectRevert(ReentrancyGuard.ReentrancyGuardReentrantCall.selector);
        presale.buyWithStablecoin(address(evil), 100 ether, address(0), 0);
        assertEq(presale.purchasedTokens(alice), 0);
    }

    function test_Reentrancy_ClaimDuringTransferFromBlocked() public {
        ReentrantToken evil = new ReentrantToken();
        vm.prank(owner);
        presale.setAcceptedStablecoin(address(evil), true);
        _warpToStart();

        evil.mint(alice, 1_000 ether);
        vm.prank(alice);
        evil.approve(address(presale), type(uint256).max);
        evil.arm(address(presale), abi.encodeCall(Presale.claim, ()));
        vm.prank(alice);
        vm.expectRevert(ReentrancyGuard.ReentrancyGuardReentrantCall.selector);
        presale.buyWithStablecoin(address(evil), 100 ether, address(0), 0);
    }

    // =============================================================================================
    // Utilitaires
    // =============================================================================================

    /// @dev Petite prévente : `count` étapes identiques (prix, stock, bonus), limites larges.
    function _deploySmallSale(uint256 price, uint256 stock, uint16 bonusBps, uint256 count)
        internal
        returns (Presale p)
    {
        p = new Presale(IERC20(address(token)), treasury, owner, Presale.FundsMode.Direct);
        Presale.StageConfig[] memory cfg = new Presale.StageConfig[](count);
        for (uint256 i = 0; i < count; ++i) {
            cfg[i] = Presale.StageConfig(price, stock, bonusBps);
        }
        vm.startPrank(owner);
        p.setStages(cfg);
        p.setSaleTimes(startAt, endAt);
        p.setClaimStartTime(claimAt);
        p.setPurchaseLimits(10 ether, 1_000_000 ether);
        p.setCaps(0, 1_000_000 ether);
        p.setAcceptedStablecoin(address(usdt18), true);
        token.approve(address(p), stock * count * 2);
        p.depositSaleTokens(stock * count * 2);
        vm.stopPrank();
    }
}

/// @notice Tests du mode Escrow : séquestre, soft cap, remboursements et retrait vers la trésorerie.
contract PresaleEscrowTest is PresaleBase {
    function setUp() public override {
        super.setUp();
        presale = _deployPresale(Presale.FundsMode.Escrow);
    }

    function test_Escrow_FundsStayInContract() public {
        _warpToStart();
        _buy18(presale, alice, 100, address(0));
        _buy6(presale, alice, 50, address(0));
        _buyNative(presale, alice, 1 ether, address(0));

        assertEq(usdt18.balanceOf(address(presale)), 100 ether);
        assertEq(usdt6.balanceOf(address(presale)), 50e6);
        assertEq(address(presale).balance, 1 ether);
        assertEq(usdt18.balanceOf(treasury), 0);
        assertEq(treasury.balance, 0);
        assertEq(presale.paidAmount(alice, address(usdt18)), 100 ether);
        assertEq(presale.paidAmount(alice, address(usdt6)), 50e6);
        assertEq(presale.paidAmount(alice, address(0)), 1 ether);
        assertEq(presale.escrowedBalance(address(usdt18)), 100 ether);
    }

    function test_Escrow_RefundWhenSoftCapMissed() public {
        _warpToStart();
        _buy18(presale, alice, 100, address(0));
        _buy6(presale, alice, 50, address(0));
        _buyNative(presale, alice, 1 ether, address(0));
        _buy18(presale, bob, 200, alice);

        vm.prank(alice);
        vm.expectRevert(Presale.RefundsNotAvailable.selector);
        presale.refund(address(usdt18));

        vm.warp(endAt);
        assertTrue(presale.refundsEnabled());
        assertEq(presale.claimableOf(alice), 0);
        assertEq(presale.tokensReserved(), 0);

        uint256 soldBefore = presale.totalTokensSold();
        uint256 aliceOwed = presale.purchasedTokens(alice);
        vm.expectEmit(address(presale));
        emit Presale.Refunded(alice, address(usdt18), 100 ether);
        vm.prank(alice);
        presale.refund(address(usdt18));
        assertEq(usdt18.balanceOf(alice), 100 ether);
        assertEq(presale.purchasedTokens(alice), 0);
        assertEq(presale.totalTokensSold(), soldBefore - aliceOwed);

        vm.startPrank(alice);
        presale.refund(address(usdt6));
        presale.refund(address(0));
        vm.expectRevert(Presale.NothingToRefund.selector);
        presale.refund(address(usdt18));
        vm.stopPrank();
        assertEq(usdt6.balanceOf(alice), 50e6);
        assertEq(alice.balance, 1 ether);

        vm.prank(bob);
        presale.refund(address(usdt18));
        assertEq(usdt18.balanceOf(bob), 200 ether);
        assertEq(usdt18.balanceOf(address(presale)), 0);
        assertEq(presale.escrowedBalance(address(usdt18)), 0);
        assertEq(presale.totalTokensSold(), 0);
    }

    function test_Escrow_ClaimDisabledInRefundMode() public {
        _warpToStart();
        _buy18(presale, alice, 100, address(0));
        _warpToClaim();
        vm.prank(alice);
        vm.expectRevert(Presale.ClaimsDisabledRefundMode.selector);
        presale.claim();
    }

    function test_Escrow_OwnerRecoversAllTokensInRefundMode() public {
        _warpToStart();
        _buy18(presale, alice, 100, address(0));
        vm.warp(endAt);
        vm.prank(owner);
        presale.withdrawUnsoldTokens(owner);
        assertEq(token.balanceOf(address(presale)), 0);
    }

    function test_Escrow_SoftCapReachedWithdrawToTreasury() public {
        Presale p = _escrowWithLowSoftCap();
        _warpToStart();
        _buy18(p, alice, 1_000, address(0));
        _buyNative(p, bob, 1 ether, address(0));

        vm.warp(endAt);
        assertFalse(p.refundsEnabled());
        vm.prank(alice);
        vm.expectRevert(Presale.RefundsNotAvailable.selector);
        p.refund(address(usdt18));

        vm.startPrank(owner);
        vm.expectEmit(address(p));
        emit Presale.RaisedFundsWithdrawn(address(usdt18), treasury, 1_000 ether);
        p.withdrawRaisedFunds(address(usdt18));
        p.withdrawRaisedFunds(address(0));
        vm.expectRevert(Presale.NothingToWithdraw.selector);
        p.withdrawRaisedFunds(address(usdt18));
        vm.stopPrank();
        assertEq(usdt18.balanceOf(treasury), 1_000 ether);
        assertEq(treasury.balance, 1 ether);

        _warpToClaim();
        vm.prank(alice);
        p.claim();
        assertEq(token.balanceOf(alice), 110_000 ether * 2_000 / 10_000);
    }

    function test_Escrow_WithdrawDuringSaleOnceSoftCapReached() public {
        Presale p = _escrowWithLowSoftCap();
        _warpToStart();
        _buy18(p, alice, 990, address(0));
        vm.prank(owner);
        vm.expectRevert(Presale.SoftCapNotReached.selector);
        p.withdrawRaisedFunds(address(usdt18));

        _buy18(p, bob, 10, address(0)); // soft cap (1 000 $) atteint pendant la prévente
        vm.prank(owner);
        p.withdrawRaisedFunds(address(usdt18));
        assertEq(usdt18.balanceOf(treasury), 1_000 ether);

        // Les achats suivants restent en séquestre jusqu'au prochain retrait.
        _buy18(p, carol, 50, address(0));
        assertEq(p.escrowedBalance(address(usdt18)), 50 ether);
    }

    function test_Escrow_FeeOnTransferRejected() public {
        MockFeeToken fee = new MockFeeToken();
        vm.prank(owner);
        presale.setAcceptedStablecoin(address(fee), true);
        _warpToStart();
        fee.mint(alice, 100 ether);
        vm.startPrank(alice);
        fee.approve(address(presale), 100 ether);
        vm.expectRevert(Presale.FeeOnTransferNotSupported.selector);
        presale.buyWithStablecoin(address(fee), 100 ether, address(0), 0);
        vm.stopPrank();
    }

    function test_Escrow_RecoverCannotTouchEscrow() public {
        _warpToStart();
        _buy18(presale, alice, 100, address(0));
        deal(address(usdt18), address(presale), 105 ether, true); // 5 USDT envoyés par erreur
        vm.startPrank(owner);
        vm.expectRevert(abi.encodeWithSelector(Presale.InsufficientRecoverableBalance.selector, 5 ether));
        presale.recoverERC20(address(usdt18), 6 ether);
        presale.recoverERC20(address(usdt18), 5 ether);
        vm.stopPrank();
        assertEq(usdt18.balanceOf(address(presale)), 100 ether);
    }

    function test_Escrow_NativeRefundReentrancyBlocked() public {
        _warpToStart();
        ReentrantBuyer attacker = new ReentrantBuyer(address(presale));
        vm.deal(address(attacker), 1 ether);
        attacker.execute(abi.encodeCall(Presale.buyWithNative, (address(0), 0)), 1 ether);
        assertEq(presale.paidAmount(address(attacker), address(0)), 1 ether);

        vm.warp(endAt);
        attacker.setPayload(abi.encodeCall(Presale.refund, (address(0))));
        // La tentative de réentrance fait échouer la réception, donc le transfert natif.
        vm.expectRevert(Presale.NativeTransferFailed.selector);
        attacker.execute(abi.encodeCall(Presale.refund, (address(0))), 0);
        assertEq(address(presale).balance, 1 ether);
        assertEq(presale.paidAmount(address(attacker), address(0)), 1 ether);

        // Sans réentrance, le remboursement fonctionne.
        attacker.setPayload("");
        attacker.execute(abi.encodeCall(Presale.refund, (address(0))), 0);
        assertEq(address(attacker).balance, 1 ether);
    }

    function _escrowWithLowSoftCap() internal returns (Presale p) {
        p = new Presale(IERC20(address(token)), treasury, owner, Presale.FundsMode.Escrow);
        vm.startPrank(owner);
        p.setStages(PresaleConfig.defaultStages());
        p.setSaleTimes(startAt, endAt);
        p.setClaimStartTime(claimAt);
        p.setPurchaseLimits(10 ether, 10_000 ether);
        p.setCaps(1_000 ether, 500_000 ether);
        p.setVesting(2_000, 0, 30 days);
        p.setAcceptedStablecoin(address(usdt18), true);
        p.setPriceFeed(address(feed), 1 hours);
        token.approve(address(p), ALLOCATION);
        p.depositSaleTokens(ALLOCATION);
        vm.stopPrank();
    }
}
