// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test, Vm} from "forge-std/Test.sol";
import {Deployers} from "@uniswap/v4-core/test/utils/Deployers.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {Hooks} from "@uniswap/v4-core/src/libraries/Hooks.sol";
import {LPFeeLibrary} from "@uniswap/v4-core/src/libraries/LPFeeLibrary.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {BaseHook} from "@uniswap/v4-periphery/src/utils/BaseHook.sol";
import {MoradoFeeHook} from "../src/MoradoFeeHook.sol";

contract MoradoFeeHookTest is Test, Deployers {
    uint24 constant LOW = 500; // 0.05%
    uint24 constant NORMAL = 3000; // 0.30%
    uint24 constant HIGH = 10000; // 1.00%
    bytes32 constant SWAP_SIG = keccak256("Swap(bytes32,address,int128,int128,uint160,uint128,int24,uint24)");

    MoradoFeeHook hook;
    address updater = makeAddr("updater");

    function setUp() public {
        deployFreshManagerAndRouters();
        deployMintAndApprove2Currencies();
        address flags = address(uint160(Hooks.BEFORE_SWAP_FLAG) | (uint160(0x4444) << 144));
        deployCodeTo("MoradoFeeHook.sol:MoradoFeeHook", abi.encode(manager, updater, LOW, HIGH, NORMAL), flags);
        hook = MoradoFeeHook(flags);
        (key,) = initPoolAndAddLiquidity(
            currency0, currency1, IHooks(address(hook)), LPFeeLibrary.DYNAMIC_FEE_FLAG, SQRT_PRICE_1_1
        );
        vm.warp(1_800_000_000);
    }

    function _swapFee(bool zeroForOne) internal returns (uint24) {
        vm.recordLogs();
        swap(key, zeroForOne, -1e15, ZERO_BYTES);
        Vm.Log[] memory logs = vm.getRecordedLogs();
        for (uint256 i; i < logs.length; i++) {
            if (logs[i].topics[0] == SWAP_SIG) {
                (,,,,, uint24 f) = abi.decode(logs[i].data, (int128, int128, uint160, uint128, int24, uint24));
                return f;
            }
        }
        revert("no Swap event");
    }

    function test_onlyBeforeSwapPermission() public view {
        Hooks.Permissions memory p = hook.getHookPermissions();
        assertTrue(p.beforeSwap);
        assertFalse(p.beforeInitialize || p.afterInitialize);
        assertFalse(p.beforeAddLiquidity || p.afterAddLiquidity);
        assertFalse(p.beforeRemoveLiquidity || p.afterRemoveLiquidity);
        assertFalse(p.afterSwap || p.beforeDonate || p.afterDonate);
        assertFalse(p.beforeSwapReturnDelta || p.afterSwapReturnDelta);
        assertFalse(p.afterAddLiquidityReturnDelta || p.afterRemoveLiquidityReturnDelta);
        // The deployed address carries exactly the beforeSwap bit among the 14 permission bits.
        assertEq(uint160(address(hook)) & Hooks.ALL_HOOK_MASK, Hooks.BEFORE_SWAP_FLAG);
    }

    function test_initialFeeIsPaid() public {
        assertEq(_swapFee(true), NORMAL);
        assertEq(_swapFee(false), NORMAL);
    }

    function test_onlyUpdaterCanSet() public {
        vm.expectRevert(MoradoFeeHook.NotUpdater.selector);
        hook.setFee(HIGH, 1);
        vm.prank(makeAddr("someone"));
        vm.expectRevert(MoradoFeeHook.NotUpdater.selector);
        hook.setFee(HIGH, 1);
    }

    function test_boundsHold() public {
        vm.startPrank(updater);
        vm.expectRevert(abi.encodeWithSelector(MoradoFeeHook.FeeOutOfBounds.selector, LOW - 1));
        hook.setFee(LOW - 1, 1);
        vm.expectRevert(abi.encodeWithSelector(MoradoFeeHook.FeeOutOfBounds.selector, HIGH + 1));
        hook.setFee(HIGH + 1, 1);
        hook.setFee(LOW, 1);
        vm.warp(block.timestamp + 1 hours);
        hook.setFee(HIGH, 2);
        vm.stopPrank();
    }

    function test_rateLimitHolds() public {
        vm.startPrank(updater);
        hook.setFee(HIGH, 7);
        uint256 next = block.timestamp + 1 hours;
        vm.warp(next - 1);
        vm.expectRevert(abi.encodeWithSelector(MoradoFeeHook.TooSoon.selector, next));
        hook.setFee(LOW, 8);
        vm.warp(next);
        hook.setFee(LOW, 8);
        vm.stopPrank();
        assertEq(hook.fee(), LOW);
        assertEq(hook.lastHcsSequence(), 8);
    }

    function test_setFeeEmitsSequence() public {
        vm.expectEmit(true, false, false, true, address(hook));
        emit MoradoFeeHook.FeeUpdated(HIGH, 42);
        vm.prank(updater);
        hook.setFee(HIGH, 42);
    }

    function test_swapsPayExactlyStoredFee() public {
        vm.prank(updater);
        hook.setFee(HIGH, 1);
        assertEq(_swapFee(true), HIGH);
        vm.warp(block.timestamp + 1 hours);
        vm.prank(updater);
        hook.setFee(LOW, 2);
        assertEq(_swapFee(false), LOW);
        assertEq(_swapFee(true), LOW);
    }

    function testFuzz_storedFeeIsPaid(uint24 f) public {
        f = uint24(bound(f, LOW, HIGH));
        vm.prank(updater);
        hook.setFee(f, 1);
        assertEq(_swapFee(true), f);
    }

    function test_constructorRejectsBadConfig() public {
        vm.expectRevert(MoradoFeeHook.InvalidConfig.selector);
        new MoradoFeeHookHarness(manager, address(0), LOW, HIGH, NORMAL);
        vm.expectRevert(MoradoFeeHook.InvalidConfig.selector);
        new MoradoFeeHookHarness(manager, updater, NORMAL, HIGH, LOW);
        vm.expectRevert(MoradoFeeHook.InvalidConfig.selector);
        new MoradoFeeHookHarness(manager, updater, LOW, 1_000_001, NORMAL);
    }
}

/// Skips BaseHook's address check so the constructor's own validation can be tested at any address.
contract MoradoFeeHookHarness is MoradoFeeHook {
    constructor(
        IPoolManager manager,
        address updater_,
        uint24 minFee_,
        uint24 maxFee_,
        uint24 initialFee
    ) MoradoFeeHook(manager, updater_, minFee_, maxFee_, initialFee) {}

    function validateHookAddress(BaseHook) internal pure override {}
}
