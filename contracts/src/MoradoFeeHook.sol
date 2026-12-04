// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {Hooks} from "@uniswap/v4-core/src/libraries/Hooks.sol";
import {LPFeeLibrary} from "@uniswap/v4-core/src/libraries/LPFeeLibrary.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {SwapParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {BeforeSwapDelta, BeforeSwapDeltaLibrary} from "@uniswap/v4-core/src/types/BeforeSwapDelta.sol";
import {BaseHook} from "@uniswap/v4-periphery/src/utils/BaseHook.sol";

/// @title MoradoFeeHook
/// @notice Sets a dynamic-fee pool's swap fee from Morado's volatility forecast. Every swap pays the stored
///         fee. The fee is changed only by the updater, within bounds fixed at deploy, at most once an hour,
///         and each change names the HCS sequence number of the forecast it followed.
/// @dev Fees are in hundredths of a bip (1_000_000 = 100%), as in v4-core's LPFeeLibrary.
contract MoradoFeeHook is BaseHook {
    uint256 public constant MIN_UPDATE_INTERVAL = 1 hours;

    address public immutable updater;
    uint24 public immutable minFee;
    uint24 public immutable maxFee;

    uint24 public fee;
    uint64 public lastUpdate;
    uint64 public lastHcsSequence;

    event FeeUpdated(uint24 fee, uint64 indexed hcsSequence);

    error NotUpdater();
    error FeeOutOfBounds(uint24 fee);
    error TooSoon(uint256 nextAllowed);
    error InvalidConfig();

    constructor(IPoolManager manager, address updater_, uint24 minFee_, uint24 maxFee_, uint24 initialFee)
        BaseHook(manager)
    {
        if (
            updater_ == address(0) || minFee_ > initialFee || initialFee > maxFee_
                || maxFee_ > LPFeeLibrary.MAX_LP_FEE
        ) revert InvalidConfig();
        updater = updater_;
        minFee = minFee_;
        maxFee = maxFee_;
        fee = initialFee;
    }

    function getHookPermissions() public pure override returns (Hooks.Permissions memory p) {
        p.beforeSwap = true;
    }

    /// @notice Sets the fee every later swap pays.
    /// @param newFee The fee in hundredths of a bip, within [minFee, maxFee].
    /// @param hcsSequence The HCS sequence number of the forecast this change follows.
    function setFee(uint24 newFee, uint64 hcsSequence) external {
        if (msg.sender != updater) revert NotUpdater();
        if (newFee < minFee || newFee > maxFee) revert FeeOutOfBounds(newFee);
        if (lastUpdate != 0 && block.timestamp < lastUpdate + MIN_UPDATE_INTERVAL) {
            revert TooSoon(lastUpdate + MIN_UPDATE_INTERVAL);
        }
        fee = newFee;
        lastUpdate = uint64(block.timestamp);
        lastHcsSequence = hcsSequence;
        emit FeeUpdated(newFee, hcsSequence);
    }

    function _beforeSwap(address, PoolKey calldata, SwapParams calldata, bytes calldata)
        internal
        view
        override
        returns (bytes4, BeforeSwapDelta, uint24)
    {
        return (this.beforeSwap.selector, BeforeSwapDeltaLibrary.ZERO_DELTA, fee | LPFeeLibrary.OVERRIDE_FEE_FLAG);
    }
}
