import hardhatEthers from "@nomicfoundation/hardhat-ethers";
import hardhatKeystore from "@nomicfoundation/hardhat-keystore";
import hardhatVerify from "@nomicfoundation/hardhat-verify";
import { configVariable, defineConfig } from "hardhat/config";

export default defineConfig({
  plugins: [hardhatEthers, hardhatKeystore, hardhatVerify],
  solidity: {
    profiles: {
      default: {
        version: "0.8.24",
        settings: {
          evmVersion: "cancun",
          optimizer: { enabled: false },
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
  networks: {
    battlechain: {
      type: "http",
      chainType: "l1",
      url: "https://testnet.battlechain.com:3051",
      accounts: [configVariable("PRIVATE_KEY")],
    },
  },
  // Register the BattleChain testnet block explorer so hardhat-verify knows
  // where to submit source code (chain ID 627).
  chainDescriptors: {
    627: {
      name: "BattleChain Testnet",
      blockExplorers: {
        etherscan: {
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
