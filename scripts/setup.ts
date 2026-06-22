/// @notice Step 1 (Protocol): Deploy MockToken + VulnerableVault, seed the vault.
///
/// Two deployment mechanisms — matches Patrick's pattern in cyfrin/vyper-template:
///
///   - MockToken          → hardhat-ignition (Token module). Address is tracked
///                          in ignition's deployment journal (ignition/deployments/<id>/).
///   - VulnerableVault    → @cyfrin/battlechain-lib-js bcDeploy(). Routes through
///                          BattleChainDeployer so the AttackRegistry recognizes
///                          it as a top-level contract (otherwise
///                          requestUnderAttack reverts). The address lands in
///                          .bc_deployments.json keyed by chain ID.
///
/// On testnet we also call `hardhat-verify` programmatically after each deploy
/// (matching vyper-template's inline `bc.verify_contract` calls). Skipped on
/// local / forked networks.
///
/// Prerequisites:
///   PRIVATE_KEY — stored in Hardhat keystore (npx hardhat keystore set PRIVATE_KEY)
///
/// Usage:
///   npm run setup

import { AbiCoder } from "ethers";
import { network } from "hardhat";

import * as bc from "@cyfrin/battlechain-lib-js";

import TokenModule from "../ignition/modules/Token.js";
import VaultArtifact from "../artifacts/src/VulnerableVault.sol/VulnerableVault.json" with { type: "json" };
import { findBuildInfoFor } from "./_buildInfo.js";

const SEED_AMOUNT = 1000n * 10n ** 18n; // 1000 tokens

const { ethers: hethers, ignition } = await network.getOrCreate();
const [signer] = await hethers.getSigners();

const skipVerify =
  (await hethers.provider.send("hardhat_metadata", []).catch(() => null)) !== null;

// 1. Deploy MockToken via Hardhat Ignition (vanilla deploy, ignition tracks address).
const { token } = await ignition.deploy(TokenModule);
const tokenAddress = await token.getAddress();
console.log("MockToken deployed:", tokenAddress);

if (!skipVerify) {
  const tokenBI = findBuildInfoFor("src/MockToken.sol", "MockToken");
  await bc.verifyContract({
    address: tokenAddress,
    contractFqn: tokenBI.inputFqn,
    compilerVersion: tokenBI.solcLongVersion,
    standardJsonInput: tokenBI.input,
    optimizationUsed: false,
    evmVersion: "cancun",
    runner: signer,
  });
}

// 2. Deploy VulnerableVault via BattleChainDeployer (@cyfrin/battlechain-lib-js).
const { address: vaultAddress, contract: vault } = await bc.bcDeploy(
  signer,
  {
    abi: VaultArtifact.abi,
    bytecode: VaultArtifact.bytecode,
    contractName: "VulnerableVault",
  },
  [tokenAddress],
);
console.log("VulnerableVault deployed:", vaultAddress);

if (!skipVerify) {
  const vaultBI = findBuildInfoFor("src/VulnerableVault.sol", "VulnerableVault");
  const encodedArgs = AbiCoder.defaultAbiCoder().encode(["address"], [tokenAddress]);
  await bc.verifyContract({
    address: vaultAddress,
    contractFqn: vaultBI.inputFqn,
    compilerVersion: vaultBI.solcLongVersion,
    standardJsonInput: vaultBI.input,
    constructorArgs: encodedArgs,
    optimizationUsed: false,
    evmVersion: "cancun",
    runner: signer,
  });
}

// 3. Seed the vault with tokens to represent protocol liquidity.
await (await token.mint(signer.address, SEED_AMOUNT)).wait();
await (await token.approve(vaultAddress, SEED_AMOUNT)).wait();
await (await vault.deposit(SEED_AMOUNT)).wait();
console.log(`Vault seeded with ${Number(SEED_AMOUNT / 10n ** 18n)} tokens`);

console.log("\nNext step: npm run create-agreement");
