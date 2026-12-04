// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

// M4: the morado.eth fleet on Sepolia ENSv2 (plan 5.6), in one run with Eddy's owner key.
//   eth.morado.eth, hbar.morado.eth      market names, on the market resolver
//   <persona>.<market>.morado.eth        one name per persona, on the persona resolver
// The forecaster is granted the latest-forecast text key on the market resolver and nothing else
// (a text-key grant covers every name of its resolver, so personas live on a separate resolver).
// Records come from EnsFleetData.sol (generated from the repo). SITE_URL and FORECASTER come from the environment.
import {Script, console} from "forge-std/Script.sol";
import {EnsFleetData, MarketRecord, PersonaRecord} from "./EnsFleetData.sol";

struct Grant {
    address account;
    uint256 roleBitmap;
}

interface IVerifiableFactory {
    function deployProxy(address implementation, uint256 salt, bytes calldata data) external returns (address);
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

contract EnsFleet is Script {
    address constant VERIFIABLE_FACTORY = 0xDa70306C98E97eCe36F997a21368e53298572991;
    address constant PERMISSIONED_RESOLVER_IMPL = 0x115eb53F0c60696633855F90b138178Fb40b2b2C;
    address constant USER_REGISTRY_IMPL = 0x9BD8a88719068D09ecee662f36C0E3856708366a;
    // morado.eth's subregistry, from M0 check 7 (docs/DEPLOYMENTS.md).
    address constant MORADO_REGISTRY = 0x398a6904e9Ca43f2545E3A9b63d9E04683462FE1;
    // morado.eth's resolver, from M0 check 7. The avatar (brand/avatar.svg as a data URI) is set here.
    address constant MORADO_RESOLVER = 0x2979170f16fDf389D076bFe16682c3391c25E6b9;

    uint256 constant R_ALL = (1 << 0) | (1 << 4) | (1 << 8) | (1 << 12) | (1 << 16) | (1 << 20) | (1 << 24) | (1 << 28)
        | (1 << 124);
    uint256 constant G_ALL = (1 << 0) | (1 << 8) | (1 << 12) | (1 << 16) | (1 << 20) | (1 << 24) | (1 << 124);
    uint256 constant G_NAME = (1 << 20) | (1 << 24); // set subregistry, set resolver
    string constant LATEST = "latest-forecast";
    uint64 constant TERM = 300 days; // inside morado.eth's 365-day registration

    function withAdmin(uint256 roles) internal pure returns (uint256) {
        return roles | (roles << 128);
    }

    function dns(string memory a, string memory b) internal pure returns (bytes memory) {
        return abi.encodePacked(uint8(bytes(a).length), a, uint8(bytes(b).length), b, uint8(6), "morado", uint8(3), "eth", uint8(0));
    }

    function dns(string memory a) internal pure returns (bytes memory) {
        return abi.encodePacked(uint8(bytes(a).length), a, uint8(6), "morado", uint8(3), "eth", uint8(0));
    }

    function resolverProxy(address owner, string memory tag) internal returns (address) {
        Grant[] memory g = new Grant[](1);
        g[0] = Grant(owner, withAdmin(R_ALL));
        return IVerifiableFactory(VERIFIABLE_FACTORY).deployProxy(
            PERMISSIONED_RESOLVER_IMPL,
            uint256(keccak256(abi.encode(tag, owner))),
            abi.encodeCall(IPermissionedResolver.initialize, (g, new bytes[](0)))
        );
    }

    function registryProxy(address owner, string memory tag) internal returns (address) {
        Grant[] memory g = new Grant[](1);
        g[0] = Grant(owner, withAdmin(G_ALL));
        return IVerifiableFactory(VERIFIABLE_FACTORY).deployProxy(
            USER_REGISTRY_IMPL, uint256(keccak256(abi.encode(tag, owner))), abi.encodeCall(IUserRegistry.initialize, (g))
        );
    }

    function run() external {
        string memory site = vm.envString("SITE_URL"); // e.g. https://morado.vercel.app (no trailing slash)
        address forecaster = vm.envAddress("FORECASTER");
        MarketRecord[] memory markets = EnsFleetData.markets();
        PersonaRecord[] memory personas = EnsFleetData.personas();

        vm.startBroadcast();
        address owner = msg.sender;
        uint64 expiry = uint64(block.timestamp + TERM);
        IPermissionedResolver marketResolver = IPermissionedResolver(resolverProxy(owner, "morado-market-resolver"));
        IPermissionedResolver personaResolver = IPermissionedResolver(resolverProxy(owner, "morado-persona-resolver"));
        console.log("market resolver", address(marketResolver));
        console.log("persona resolver", address(personaResolver));
        string memory avatar = EnsFleetData.AVATAR;
        IPermissionedResolver(MORADO_RESOLVER).setText(
            abi.encodePacked(uint8(6), "morado", uint8(3), "eth", uint8(0)), "avatar", avatar
        );

        for (uint256 i; i < markets.length; i++) {
            MarketRecord memory m = markets[i];
            address reg = registryProxy(owner, string.concat("morado-registry-", m.label));
            console.log(string.concat(m.label, ".morado.eth registry"), reg);
            IUserRegistry(MORADO_REGISTRY).register(m.label, owner, reg, address(marketResolver), withAdmin(G_NAME), expiry);
            bytes memory name = dns(m.label);
            marketResolver.setText(name, "agent-context", m.context);
            marketResolver.setText(name, "agent-endpoint[web]", string.concat(site, "/market/", m.label));
            marketResolver.setText(name, "url", string.concat(site, "/market/", m.label));
            marketResolver.setText(name, "avatar", avatar);
            if (bytes(m.latest).length > 0) marketResolver.setText(name, LATEST, m.latest);
            marketResolver.grantSetterRoles(abi.encodeCall(IPermissionedResolver.setText, (name, LATEST, "")), forecaster);

            for (uint256 j; j < personas.length; j++) {
                PersonaRecord memory p = personas[j];
                if (keccak256(bytes(p.market)) != keccak256(bytes(m.label))) continue;
                IUserRegistry(reg).register(p.label, owner, address(0), address(personaResolver), withAdmin(G_NAME), expiry);
                bytes memory pn = dns(p.label, p.market);
                personaResolver.setText(pn, "description", p.description);
                personaResolver.setText(pn, "volume-share", p.volumeShare);
                personaResolver.setText(pn, "stats", p.stats);
                personaResolver.setText(pn, "agent-endpoint[web]", string.concat(site, "/personas/", p.market, "/", p.label));
            }
        }
        vm.stopBroadcast();
    }
}
