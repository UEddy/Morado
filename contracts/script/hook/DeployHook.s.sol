// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

// M4: deploy MoradoFeeHook on Sepolia, create the dynamic-fee pool it prices and seed it (plan 5.5, D7).
// Signed with the forecaster's testnet key, which is also the hook's updater. Never the owner key.
//   ETH_PRICE   whole USD per ETH to open the pool at (from the mainnet pool), e.g. 3000
// Sepolia charges far more gas for new state than Foundry's local EVM (the hook create: 947k local, 6.6M by
// the node). Run with --gas-estimate-multiplier 1000 so every transaction carries an explicit, ample limit.
import {Script, console} from "forge-std/Script.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {Hooks} from "@uniswap/v4-core/src/libraries/Hooks.sol";
import {LPFeeLibrary} from "@uniswap/v4-core/src/libraries/LPFeeLibrary.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {ModifyLiquidityParams, SwapParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {PoolSwapTest} from "@uniswap/v4-core/src/test/PoolSwapTest.sol";
import {PoolModifyLiquidityTest} from "@uniswap/v4-core/src/test/PoolModifyLiquidityTest.sol";
import {HookMiner} from "@uniswap/v4-periphery/src/utils/HookMiner.sol";
import {MoradoFeeHook} from "../../src/MoradoFeeHook.sol";
import {MoradoTestToken} from "../../src/MoradoTestToken.sol";

contract DeployHook is Script {
    // Uniswap v4 on Sepolia, from developers.uniswap.org (docs/DEPLOYMENTS.md).
    IPoolManager constant MANAGER = IPoolManager(0xE03A1074c86CFeDd5C142C4F04F1a1536e203543);
    PoolSwapTest constant SWAP = PoolSwapTest(0x9B6b46e2c869aa39918Db7f52f5557FE577B6eEe);
    PoolModifyLiquidityTest constant LIQ = PoolModifyLiquidityTest(0x0C478023803a644c94c4CE1C1e7b9A087e411B0A);
    address constant CREATE2_DEPLOYER = 0x4e59b44847b379578588920cA78FbF26c0B4956C;

    uint24 constant LOW = 500; // 0.05%, low band
    uint24 constant NORMAL = 3000; // 0.30%, normal band
    uint24 constant HIGH = 10000; // 1.00%, high band
    int24 constant SPACING = 60;
    uint256 constant SUPPLY = 1e27;

    function sqrt(uint256 x) internal pure returns (uint256 y) {
        if (x == 0) return 0;
        uint256 z = (x + 1) / 2;
        y = x;
        while (z < y) (y, z) = (z, (x / z + z) / 2);
    }

    function run() external {
        uint256 ethPrice = vm.envUint("ETH_PRICE");
        address updater = msg.sender;

        bytes memory args = abi.encode(MANAGER, updater, LOW, HIGH, NORMAL);
        (address predicted, bytes32 salt) =
            HookMiner.find(CREATE2_DEPLOYER, uint160(Hooks.BEFORE_SWAP_FLAG), type(MoradoFeeHook).creationCode, args);

        vm.startBroadcast();
        MoradoFeeHook hook = new MoradoFeeHook{salt: salt}(MANAGER, updater, LOW, HIGH, NORMAL);
        require(address(hook) == predicted, "hook address");
        MoradoTestToken weth = new MoradoTestToken("Morado Test ETH", "mETH", SUPPLY);
        MoradoTestToken usd = new MoradoTestToken("Morado Test USD", "mUSD", SUPPLY);

        (MoradoTestToken t0, MoradoTestToken t1) = address(weth) < address(usd) ? (weth, usd) : (usd, weth);
        PoolKey memory key = PoolKey(
            Currency.wrap(address(t0)), Currency.wrap(address(t1)), LPFeeLibrary.DYNAMIC_FEE_FLAG, SPACING, IHooks(address(hook))
        );
        // price = token1 per token0, both 18 decimals; sqrtPriceX96 = sqrt(price * 2^192)
        uint160 sqrtPrice = uint160(t0 == weth ? sqrt(ethPrice << 192) : sqrt((uint256(1) << 192) / ethPrice));
        MANAGER.initialize(key, sqrtPrice);

        t0.approve(address(LIQ), type(uint256).max);
        t1.approve(address(LIQ), type(uint256).max);
        t0.approve(address(SWAP), type(uint256).max);
        t1.approve(address(SWAP), type(uint256).max);
        int24 lo = TickMath.minUsableTick(SPACING);
        int24 hi = TickMath.maxUsableTick(SPACING);
        LIQ.modifyLiquidity(key, ModifyLiquidityParams(lo, hi, 1e21, 0), "");

        // One small swap: 0.01 mETH in, paying the stored fee.
        bool ethIn0 = t0 == weth;
        SWAP.swap(
            key,
            SwapParams(ethIn0, -1e16, ethIn0 ? TickMath.MIN_SQRT_PRICE + 1 : TickMath.MAX_SQRT_PRICE - 1),
            PoolSwapTest.TestSettings(false, false),
            ""
        );
        vm.stopBroadcast();

        console.log("hook", address(hook));
        console.log("salt");
        console.logBytes32(salt);
        console.log("mETH", address(weth));
        console.log("mUSD", address(usd));
        console.log("currency0", address(t0));
        console.log("currency1", address(t1));
        console.log("sqrtPriceX96", uint256(sqrtPrice));
    }
}
