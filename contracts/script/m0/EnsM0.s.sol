// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

// M0 check 7: register morado.eth on Sepolia ENSv2, create test.morado.eth, set a text record,
// and grant a delegate permission to set exactly one text key.
// Addresses: docs.ens.domains/learn/deployments, "Sepolia (ENSv2)".
// Sources and ABIs: github.com/ensdomains/contracts-v2 at 07e55a056f5b6a9c90119f501bdd05714e67dddd.
import {Script, console} from "forge-std/Script.sol";

struct Grant {
    address account;
    uint256 roleBitmap;
}

interface IERC20Mintable {
    function mint(address to, uint256 amount) external;
    function approve(address spender, uint256 amount) external returns (bool);
}

interface IVerifiableFactory {
    function deployProxy(address implementation, uint256 salt, bytes calldata data) external returns (address);
}

interface IETHRegistrar {
    function makeCommitment(
        string calldata label,
        address owner,
        bytes32 secret,
        address subregistry,
        address resolver,
        uint64 duration,
        bytes32 referrer
    ) external pure returns (bytes32);
    function commit(bytes32 commitment) external;
    function commitmentAt(bytes32 commitment) external view returns (uint64);
    function register(
        string calldata label,
        address owner,
        bytes32 secret,
        address subregistry,
        address resolver,
        uint64 duration,
        address paymentToken,
        bytes32 referrer
    ) external returns (uint256);
    function getRegisterPrice(string calldata label, uint64 duration, address paymentToken)
        external
        view
        returns (uint256 base, uint256 premium);
}

interface IUserRegistry {
    function initialize(Grant[] calldata grants) external;
    function register(
        string calldata label,
        address owner,
        address registry,
        address resolver,
        uint256 roleBitmap,
        uint64 expiry
    ) external returns (uint256);
}

interface IPermissionedResolver {
    function initialize(Grant[] calldata grants, bytes[] calldata calls) external;
    function setText(bytes calldata name, string calldata key, string calldata value) external;
    function grantSetterRoles(bytes calldata setter, address account) external returns (bool);
}

contract EnsM0 is Script {
    address constant ETH_REGISTRAR = 0xf633e7FC17e2bbE0D0965D18ec1821dcB754a3d3;
    address constant VERIFIABLE_FACTORY = 0xDa70306C98E97eCe36F997a21368e53298572991;
    address constant PERMISSIONED_RESOLVER_IMPL = 0x115eb53F0c60696633855F90b138178Fb40b2b2C;
    address constant USER_REGISTRY_IMPL = 0x9BD8a88719068D09ecee662f36C0E3856708366a;
    address constant MOCK_USDC = 0x240b0316Df57887DBBE58b586508b19e633a14aa;

    // PermissionedResolverLib roles (resolver/libraries/PermissionedResolverLib.sol)
    uint256 constant R_SET_ADDRESS = 1 << 0;
    uint256 constant R_SET_TEXT = 1 << 4;
    uint256 constant R_SET_CONTENTHASH = 1 << 8;
    uint256 constant R_SET_ABI = 1 << 12;
    uint256 constant R_SET_INTERFACE = 1 << 16;
    uint256 constant R_SET_NAME = 1 << 20;
    uint256 constant R_SET_DATA = 1 << 24;
    uint256 constant R_LINK = 1 << 28;
    uint256 constant R_UPGRADE = 1 << 124;

    // RegistryRolesLib roles (registry/libraries/RegistryRolesLib.sol)
    uint256 constant G_REGISTRAR = 1 << 0;
    uint256 constant G_SET_PARENT = 1 << 8;
    uint256 constant G_UNREGISTER = 1 << 12;
    uint256 constant G_RENEW = 1 << 16;
    uint256 constant G_SET_SUBREGISTRY = 1 << 20;
    uint256 constant G_SET_RESOLVER = 1 << 24;
    uint256 constant G_UPGRADE = 1 << 124;

    string constant LABEL = "morado";
    string constant SUB_LABEL = "test";
    uint64 constant DURATION = 365 days;
    string constant DELEGATED_KEY = "m0-delegated";

    function withAdmin(uint256 roles) internal pure returns (uint256) {
        return roles | (roles << 128);
    }

    function secret(address owner) internal pure returns (bytes32) {
        return keccak256(abi.encode("morado-m0", owner));
    }

    function dnsName() internal pure returns (bytes memory) {
        return abi.encodePacked(uint8(4), "test", uint8(6), "morado", uint8(3), "eth", uint8(0));
    }

    /// Step 1 (owner key): deploy the resolver and the morado.eth subregistry, then commit.
    function step1() external {
        vm.startBroadcast();
        address owner = msg.sender;
        Grant[] memory rg = new Grant[](1);
        rg[0] = Grant(
            owner,
            withAdmin(
                R_SET_ADDRESS | R_SET_TEXT | R_SET_CONTENTHASH | R_SET_ABI | R_SET_INTERFACE | R_SET_NAME
                    | R_SET_DATA | R_LINK | R_UPGRADE
            )
        );
        bytes memory rInit = abi.encodeCall(IPermissionedResolver.initialize, (rg, new bytes[](0)));
        address resolver = IVerifiableFactory(VERIFIABLE_FACTORY).deployProxy(
            PERMISSIONED_RESOLVER_IMPL, uint256(keccak256(abi.encode("morado-resolver", owner))), rInit
        );

        Grant[] memory gg = new Grant[](1);
        gg[0] = Grant(
            owner,
            withAdmin(
                G_REGISTRAR | G_SET_PARENT | G_UNREGISTER | G_RENEW | G_SET_SUBREGISTRY | G_SET_RESOLVER | G_UPGRADE
            )
        );
        bytes memory gInit = abi.encodeCall(IUserRegistry.initialize, (gg));
        address subregistry = IVerifiableFactory(VERIFIABLE_FACTORY).deployProxy(
            USER_REGISTRY_IMPL, uint256(keccak256(abi.encode("morado-registry", owner))), gInit
        );

        bytes32 c = IETHRegistrar(ETH_REGISTRAR).makeCommitment(
            LABEL, owner, secret(owner), subregistry, resolver, DURATION, bytes32(0)
        );
        IETHRegistrar(ETH_REGISTRAR).commit(c);
        vm.stopBroadcast();
        console.log("resolver", resolver);
        console.log("subregistry", subregistry);
        console.log("Wait at least 60 seconds, then run step2 with these two addresses.");
    }

    /// Step 2 (owner key): pay with MockUSDC, register morado.eth, create test.morado.eth,
    /// set one text record, and grant `delegate` the right to set only DELEGATED_KEY.
    function step2(address resolver, address subregistry, address delegate) external {
        vm.startBroadcast();
        address owner = msg.sender;
        (uint256 base, uint256 premium) = IETHRegistrar(ETH_REGISTRAR).getRegisterPrice(LABEL, DURATION, MOCK_USDC);
        IERC20Mintable(MOCK_USDC).mint(owner, base + premium);
        IERC20Mintable(MOCK_USDC).approve(ETH_REGISTRAR, base + premium);
        IETHRegistrar(ETH_REGISTRAR).register(
            LABEL, owner, secret(owner), subregistry, resolver, DURATION, MOCK_USDC, bytes32(0)
        );
        IUserRegistry(subregistry).register(
            SUB_LABEL,
            owner,
            address(0),
            resolver,
            withAdmin(G_SET_SUBREGISTRY | G_SET_RESOLVER),
            uint64(block.timestamp + DURATION)
        );
        IPermissionedResolver(resolver).setText(dnsName(), "description", "Morado M0 test subname");
        IPermissionedResolver(resolver).grantSetterRoles(
            abi.encodeCall(IPermissionedResolver.setText, (dnsName(), DELEGATED_KEY, "")), delegate
        );
        vm.stopBroadcast();
    }

    /// Step 3 (delegate key, not the owner key): the delegated key succeeds.
    function step3Allowed(address resolver) external {
        vm.startBroadcast();
        IPermissionedResolver(resolver).setText(dnsName(), DELEGATED_KEY, "set by delegate");
        vm.stopBroadcast();
    }

    /// Step 3b (delegate key): any other key must revert. Run as a simulation; it must fail.
    function step3Refused(address resolver) external {
        vm.startBroadcast();
        IPermissionedResolver(resolver).setText(dnsName(), "description", "should be refused");
        vm.stopBroadcast();
    }
}
