import hardhatEthers from "@nomicfoundation/hardhat-ethers";
import hardhatIgnition from "@nomicfoundation/hardhat-ignition";
import hardhatIgnitionEthers from "@nomicfoundation/hardhat-ignition-ethers";
import hardhatKeystore from "@nomicfoundation/hardhat-keystore";
import hardhatNodeTestRunner from "@nomicfoundation/hardhat-node-test-runner";
import hardhatVerify from "@nomicfoundation/hardhat-verify";
import { configVariable, defineConfig } from "hardhat/config";

// Make the default chain type "l1" so `network.connect()` with no args
// works for both the local simulated node and battlechain testnet.
declare module "hardhat/types/network" {
  // eslint-disable-next-line @typescript-eslint/no-empty-interface
  export interface ChainTypeConfig {
    defaultChainType: "l1";
  }
}

export default defineConfig({
  plugins: [
    hardhatEthers,
    hardhatIgnition,
    hardhatIgnitionEthers,
    hardhatKeystore,
    hardhatNodeTestRunner,
    hardhatVerify,
  ],
  solidity: {
    profiles: {
      default: {
        version: "0.8.24",
        settings: {
          evmVersion: "cancun",
          optimizer: { enabled: false },
          // Skip CBOR metadata embedding so deployed bytecode is purely
          // determined by source. Without this, hardhat-verify's local solc
          // and the BattleChain explorer's solc can produce different-length
          // metadata trailers (different patch revisions, WASM vs native,
          // path-handling quirks), which the explorer reports as
          // "The recompiled bytecode length doesn't match the onchain
          // bytecode length." Setting `bytecodeHash: "none"` removes that
          // class of mismatch entirely.
          metadata: {
            bytecodeHash: "none",
          },
        },
      },
    },
  },
  paths: {
    sources: "./src",
    tests: "./test",
    artifacts: "./artifacts",
    cache: "./cache",
  },
  // BattleChain testnet mines blocks lazily — often only when there's tx
  // pressure. Ignition defaults to 5 required confirmations after inclusion;
  // 1 is the minimum it accepts. Even 1 stalls if the chain doesn't produce
  // a follow-up block on its own — see the `bumpBlock()` helper in scripts
  // that pushes a self-tx during ignition deploys to keep blocks coming.
  ignition: {
    requiredConfirmations: 1,
  },
  networks: {
    // Override Hardhat's built-in "default" network (edr-simulated, chainId 31337)
    // so that BATTLECHAIN_FORK=1 forks BattleChain testnet — making the
    // BCDeployer / Registry / AttackRegistry reachable for local-first work.
    //
    // When forking, we ALSO set the local chainId to 627 (BattleChain testnet)
    // so @cyfrin/battlechain-lib-js resolves to the canonical BCDeployer / Registry /
    // AttackRegistry addresses without needing manual overrides.
    default: process.env["BATTLECHAIN_FORK"]
      ? {
          type: "edr-simulated",
          chainType: "l1",
          chainId: 627,
          forking: { url: "https://testnet.battlechain.com" },
        }
      : {
          type: "edr-simulated",
          chainType: "l1",
        },
    // Live BattleChain testnet — opt in with `--network battlechain`.
    battlechain: {
      type: "http",
      chainType: "l1",
      url: "https://testnet.battlechain.com",
      accounts: [configVariable("PRIVATE_KEY")],
    },
  },
  // Register the BattleChain testnet block explorer for both providers
  // hardhat-verify supports — `etherscan` (the compat layer most people use)
  // and `blockscout` (BattleChain's underlying explorer, accessed via the
  // same etherscan-compat API but through a different code path).
  chainDescriptors: {
    627: {
      name: "BattleChain Testnet",
      blockExplorers: {
        etherscan: {
          name: "BattleChain Explorer",
          url: "https://explorer.testnet.battlechain.com",
          apiUrl: "https://block-explorer-api.testnet.battlechain.com/api",
        },
        blockscout: {
          name: "BattleChain Explorer",
          url: "https://explorer.testnet.battlechain.com",
          apiUrl: "https://block-explorer-api.testnet.battlechain.com/api",
        },
      },
    },
  },
  verify: {
    etherscan: {
      apiKey: "not-required",
    },
  },
});
