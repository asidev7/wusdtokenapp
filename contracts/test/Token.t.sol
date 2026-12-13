// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {Token} from "../src/Token.sol";
import {MockUSDT} from "../src/mocks/MockUSDT.sol";

contract TokenTest is Test {
    Token internal token;
    address internal holder = makeAddr("holder");

    function setUp() public {
        token = new Token("MonToken", "MTK", 1_000_000_000 ether, holder);
    }

    function test_Metadata() public view {
        assertEq(token.name(), "MonToken");
        assertEq(token.symbol(), "MTK");
        assertEq(token.decimals(), 18);
    }

    function test_FixedSupplyMintedOnce() public view {
        assertEq(token.totalSupply(), 1_000_000_000 ether);
        assertEq(token.balanceOf(holder), 1_000_000_000 ether);
    }

    function test_Constructor_Reverts() public {
        vm.expectRevert(Token.InvalidRecipient.selector);
        new Token("A", "A", 1, address(0));
        vm.expectRevert(Token.InvalidSupply.selector);
        new Token("A", "A", 0, holder);
    }

    function test_Burn() public {
        vm.prank(holder);
        token.burn(1 ether);
        assertEq(token.totalSupply(), 1_000_000_000 ether - 1 ether);
    }

    function test_Permit() public {
        (address signer, uint256 pk) = makeAddrAndKey("signer");
        vm.prank(holder);
        token.transfer(signer, 10 ether);

        address spender = makeAddr("spender");
        uint256 deadline = block.timestamp + 1 hours;
        bytes32 structHash = keccak256(
            abi.encode(
                keccak256("Permit(address owner,address spender,uint256 value,uint256 nonce,uint256 deadline)"),
                signer,
                spender,
                10 ether,
                token.nonces(signer),
                deadline
            )
        );
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", token.DOMAIN_SEPARATOR(), structHash));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, digest);

        token.permit(signer, spender, 10 ether, deadline, v, r, s);
        assertEq(token.allowance(signer, spender), 10 ether);
        assertEq(token.nonces(signer), 1);
    }
}

contract MockUSDTTest is Test {
    function test_Decimals() public {
        assertEq(new MockUSDT("USDT", "USDT", 6).decimals(), 6);
        assertEq(new MockUSDT("USDT", "USDT", 18).decimals(), 18);
        vm.expectRevert(MockUSDT.InvalidDecimals.selector);
        new MockUSDT("USDT", "USDT", 19);
    }

    function test_FaucetWithCooldown() public {
        vm.warp(1_750_000_000);
        MockUSDT usdt = new MockUSDT("USDT", "USDT", 6);
        address user = makeAddr("user");

        vm.prank(user);
        usdt.faucet();
        assertEq(usdt.balanceOf(user), 10_000e6);

        vm.prank(user);
        vm.expectRevert(abi.encodeWithSelector(MockUSDT.FaucetCooldown.selector, block.timestamp + 1 hours));
        usdt.faucet();

        vm.warp(block.timestamp + 1 hours);
        vm.prank(user);
        usdt.faucet();
        assertEq(usdt.balanceOf(user), 20_000e6);
    }
}
