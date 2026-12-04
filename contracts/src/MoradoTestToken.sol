// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ERC20} from "solmate/src/tokens/ERC20.sol";

/// @title MoradoTestToken
/// @notice A Sepolia-only test token for the pool Morado seeds. The whole fixed supply is minted to the
///         deployer once; there is no other mint.
contract MoradoTestToken is ERC20 {
    constructor(string memory name_, string memory symbol_, uint256 supply) ERC20(name_, symbol_, 18) {
        _mint(msg.sender, supply);
    }
}
