// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {Hooks} from "@uniswap/v4-core/src/libraries/Hooks.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {MoradoFeeHook} from "../src/MoradoFeeHook.sol";

/// The hook exactly as deployed on Sepolia (data/sepolia.json, verified on Sourcify): the same bytecode, built
/// with the constructor arguments of the deployment. No contract change and no redeploy.
abstract contract AsDeployed is Test {
    address constant POOL_MANAGER = 0xE03A1074c86CFeDd5C142C4F04F1a1536e203543;
    address constant FORECASTER = 0x3E728958856aA41C01B4fac483a5253a6673ed52;
    uint24 constant MIN_FEE = 500; // 0.05%
    uint24 constant MAX_FEE = 10000; // 1.00%
    uint24 constant INITIAL_FEE = 3000; // 0.30%

    function deployAsDeployed() internal returns (MoradoFeeHook hook) {
        address at = address(uint160(Hooks.BEFORE_SWAP_FLAG) | (uint160(0x4444) << 144));
        deployCodeTo(
            "MoradoFeeHook.sol:MoradoFeeHook",
            abi.encode(IPoolManager(POOL_MANAGER), FORECASTER, MIN_FEE, MAX_FEE, INITIAL_FEE),
            at
        );
        hook = MoradoFeeHook(at);
    }
}

contract MoradoFeeHookFuzzTest is AsDeployed {
    uint256 constant T0 = 1_800_000_000;
    MoradoFeeHook hook;

    function setUp() public {
        hook = deployAsDeployed();
        vm.warp(T0);
    }

    function test_constructorMatchesDeployment() public view {
        assertEq(hook.updater(), FORECASTER);
        assertEq(hook.minFee(), MIN_FEE);
        assertEq(hook.maxFee(), MAX_FEE);
        assertEq(hook.fee(), INITIAL_FEE);
    }

    /// Only the forecaster can update the fee, whatever the caller, fee or sequence.
    function testFuzz_onlyForecasterCanUpdate(address caller, uint24 f, uint64 seq) public {
        vm.assume(caller != FORECASTER);
        f = uint24(bound(f, MIN_FEE, MAX_FEE));
        vm.prank(caller);
        vm.expectRevert(MoradoFeeHook.NotUpdater.selector);
        hook.setFee(f, seq);
        assertEq(hook.fee(), INITIAL_FEE);
    }

    /// Any fee outside 500 to 10000 is refused; any fee inside is stored exactly.
    function testFuzz_feeAlwaysWithinBounds(uint24 f, uint64 seq) public {
        vm.prank(FORECASTER);
        if (f < MIN_FEE || f > MAX_FEE) {
            vm.expectRevert(abi.encodeWithSelector(MoradoFeeHook.FeeOutOfBounds.selector, f));
            hook.setFee(f, seq);
            assertEq(hook.fee(), INITIAL_FEE);
        } else {
            hook.setFee(f, seq);
            assertEq(hook.fee(), f);
        }
        assertGe(hook.fee(), MIN_FEE);
        assertLe(hook.fee(), MAX_FEE);
    }

    /// After an update, a second one is refused until a full hour has passed.
    function testFuzz_atMostOneUpdatePerHour(uint256 wait, uint24 f1, uint24 f2) public {
        f1 = uint24(bound(f1, MIN_FEE, MAX_FEE));
        f2 = uint24(bound(f2, MIN_FEE, MAX_FEE));
        wait = bound(wait, 0, 3 hours);
        vm.prank(FORECASTER);
        hook.setFee(f1, 1);
        // A fixed start (setUp's warp): with via_ir, block.timestamp can be read before a vm.warp takes effect.
        uint256 first = T0;
        vm.warp(first + wait);
        vm.prank(FORECASTER);
        if (wait < 1 hours) {
            vm.expectRevert(abi.encodeWithSelector(MoradoFeeHook.TooSoon.selector, first + 1 hours));
            hook.setFee(f2, 2);
            assertEq(hook.fee(), f1);
            assertEq(hook.lastUpdate(), first);
        } else {
            hook.setFee(f2, 2);
            assertEq(hook.fee(), f2);
            assertEq(hook.lastUpdate(), first + wait);
        }
    }
}

/// Drives the deployed hook with random callers, fees and time steps, and records every update that succeeded.
contract FeeHandler is Test {
    MoradoFeeHook immutable hook;
    address immutable forecaster;
    uint256[] public updateTimes;
    uint256 public nonForecasterUpdates;
    uint256 public calls;

    constructor(MoradoFeeHook hook_, address forecaster_) {
        hook = hook_;
        forecaster = forecaster_;
    }

    function setFee(uint256 callerSeed, uint24 f, uint64 seq, uint256 wait) external {
        // vm.getBlockTimestamp, not block.timestamp: with via_ir the latter can be read before a warp takes effect.
        uint256 t = vm.getBlockTimestamp() + bound(wait, 0, 2 hours);
        vm.warp(t);
        // Half the calls come from the forecaster, the rest from any address.
        address caller = callerSeed % 2 == 0 ? forecaster : address(uint160(uint256(keccak256(abi.encode(callerSeed)))));
        // Fees from 0 to twice the cap, so about half are in bounds and updates really happen.
        f = uint24(bound(f, 0, 20000));
        calls++;
        vm.prank(caller);
        try hook.setFee(f, seq) {
            updateTimes.push(t);
            if (caller != forecaster) nonForecasterUpdates++;
        } catch {}
    }

    function updateCount() external view returns (uint256) {
        return updateTimes.length;
    }
}

contract MoradoFeeHookInvariantTest is AsDeployed {
    MoradoFeeHook hook;
    FeeHandler handler;

    function setUp() public {
        hook = deployAsDeployed();
        vm.warp(1_800_000_000);
        handler = new FeeHandler(hook, FORECASTER);
        targetContract(address(handler));
    }

    /// Every run really changed the fee, so the invariants below are not vacuous.
    function afterInvariant() public view {
        assertGt(handler.updateCount(), 0);
    }

    /// The fee is always within 500 to 10000.
    function invariant_feeWithinBounds() public view {
        assertGe(hook.fee(), MIN_FEE);
        assertLe(hook.fee(), MAX_FEE);
    }

    /// No address but the forecaster ever changed the fee.
    function invariant_onlyForecasterUpdates() public view {
        assertEq(handler.nonForecasterUpdates(), 0);
    }

    /// Successful updates are at least an hour apart.
    function invariant_atMostOneUpdatePerHour() public view {
        uint256 n = handler.updateCount();
        for (uint256 i = 1; i < n; i++) {
            assertGe(handler.updateTimes(i) - handler.updateTimes(i - 1), 1 hours);
        }
        if (n > 0) assertEq(hook.lastUpdate(), handler.updateTimes(n - 1));
    }
}
