/// @notice Run the full BattleChain Safe Harbor flow end-to-end in a single
/// process — useful for local development against a forked testnet, where
/// each `hardhat run` invocation otherwise gets a fresh ephemeral node.
///
/// Steps:
///   1. Deploy MockToken (vanilla) + VulnerableVault (via BCDeployer); seed the vault
///   2. Create + adopt Safe Harbor agreement
///   3. Request attack mode
///   4. Approve attack request via the testnet MockRegistryModerator
///   5. Deploy Attacker and drain the vault (recovery split per Safe Harbor terms)
///   6. Print final balances
///
/// Local end-to-end (forked):
///   BATTLECHAIN_FORK=1 npm run all
///
/// Live testnet:
///   RECOVERY_ADDRESS=0x... npm run all -- --network battlechain

import { Contract, ethers } from "ethers";
import { network } from "hardhat";

import * as bc from "@cyfrin/battlechain-lib-js";

import TokenModule from "../ignition/modules/Token.js";
import AttackerModule from "../ignition/modules/Attacker.js";
import TokenArtifact from "../artifacts/src/MockToken.sol/MockToken.json" with { type: "json" };
import VaultArtifact from "../artifacts/src/VulnerableVault.sol/VulnerableVault.json" with { type: "json" };
import { findBuildInfoFor } from "./_buildInfo.js";

const SEED_AMOUNT = 1000n * 10n ** 18n;
const ATTACK_SEED = 100n * 10n ** 18n;
const COMMITMENT_DAYS = 30;
const BOUNTY_BPS = 1_000n; // 10%
const BOUNTY_CAP_USD = 5_000_000n;

const { ethers: hethers, ignition } = await network.getOrCreate();

const [signer] = await hethers.getSigners();
const chainId = Number((await hethers.provider.getNetwork()).chainId);

// Use the signer's address as the recovery address by default. Override with
// RECOVERY_ADDRESS for testnet runs where signer ≠ recovery wallet.
const recoveryAddress = process.env["RECOVERY_ADDRESS"] ?? signer.address;

// Tiny helper: log tx hashes inline so a hung step shows you the pending tx.
async function send(label: string, txPromise: Promise<any>): Promise<void> {
  const tx = await txPromise;
  console.log(`  ${label}: ${tx.hash} — waiting for inclusion...`);
  await tx.wait();
}

// Forked local nodes (chainType edr-simulated) automine — no bumper needed.
// `hardhat_metadata` is a Hardhat-only JSON-RPC method; success means we're
// talking to a Hardhat/EDR provider. Live BattleChain testnet returns null.
const chainIsAutomining =
  (await hethers.provider.send("hardhat_metadata", []).catch(() => null)) !== null;

// BattleChain testnet only mines on tx pressure, so ignition's 1-confirmation
// wait can hang if no one's pushing the next block. While an ignition deploy
// is in flight, `withBlockBumper` watches block height and self-sends a
// 0-value tx if blocks stop advancing — driving production forward.
async function withBlockBumper<T>(label: string, run: () => Promise<T>): Promise<T> {
  if (chainIsAutomining) {
    return run();
  }
  let settled = false;
  const bump = async () => {
    let lastBlock = await hethers.provider.getBlockNumber();
    while (!settled) {
      await new Promise((r) => setTimeout(r, 20_000));
      if (settled) return;
      const current = await hethers.provider.getBlockNumber();
      if (current > lastBlock) {
        lastBlock = current;
        continue;
      }
      try {
        // Use "pending" nonce so we don't collide with ignition's in-flight tx.
        const nonce = await hethers.provider.getTransactionCount(
          signer.address,
          "pending",
        );
        const tx = await signer.sendTransaction({
          to: signer.address,
          value: 0n,
          nonce,
        });
        await tx.wait();
        console.log(`  [bump for ${label}] pushed block via ${tx.hash}`);
        lastBlock = await hethers.provider.getBlockNumber();
      } catch {
        // Nonce race or other transient — retry next interval.
      }
    }
  };
  const bumpPromise = bump();
  try {
    return await run();
  } finally {
    settled = true;
    await bumpPromise;
  }
}


console.log(`Network chain ID: ${chainId}`);
console.log(`Signer:           ${signer.address}`);
console.log(`Recovery address: ${recoveryAddress}\n`);

// ── Step 1: Deploy MockToken + VulnerableVault, seed the vault ────────────────
console.log("[1/6] Deploying MockToken and VulnerableVault...");
const { token } = await withBlockBumper("MockToken", () =>
  ignition.deploy(TokenModule),
);
const tokenAddress = await token.getAddress();
console.log(`  MockToken: ${tokenAddress}`);
if (!chainIsAutomining) {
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

const { address: vaultAddress, contract: vault } = await bc.bcDeploy(
  signer,
  {
    abi: VaultArtifact.abi,
    bytecode: VaultArtifact.bytecode,
    contractName: "VulnerableVault",
  },
  [tokenAddress],
);
console.log(`  VulnerableVault: ${vaultAddress}`);
if (!chainIsAutomining) {
  const vaultBI = findBuildInfoFor("src/VulnerableVault.sol", "VulnerableVault");
  const encodedArgs = ethers.AbiCoder.defaultAbiCoder().encode(
    ["address"],
    [tokenAddress],
  );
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

await send("mint", token.mint(signer.address, SEED_AMOUNT));
await send("approve", token.approve(vaultAddress, SEED_AMOUNT));
await send("deposit", vault.deposit(SEED_AMOUNT));
console.log(`  Vault seeded with ${Number(SEED_AMOUNT / 10n ** 18n)} tokens\n`);

// ── Step 2: Create + adopt Safe Harbor agreement ──────────────────────────────
console.log("[2/6] Creating + adopting Safe Harbor agreement...");
const details = bc.defaultAgreementDetails({
  protocolName: "BattleChain Starter Demo",
  contacts: [{ name: "Security Team", contact: "security@example.com" }],
  contracts: [vaultAddress],
  recoveryAddress: signer.address,
  chainId: bc.TESTNET_CHAIN_ID,
  bountyTerms: {
    bountyPercentage: 10n,
    bountyCapUsd: BOUNTY_CAP_USD,
    retainable: true,
    identity: bc.IdentityRequirements.Anonymous,
    diligenceRequirements: "",
    aggregateBountyCapUsd: 0n,
  },
});
const salt = ethers.keccak256(
  ethers.concat([ethers.toUtf8Bytes("agreement-v1"), ethers.getBytes(signer.address)]),
);
const agreementAddress = await bc.createAndAdoptAgreement(
  signer,
  details,
  signer.address,
  salt,
  { commitmentDays: COMMITMENT_DAYS },
);
console.log(`  Agreement: ${agreementAddress}`);
console.log(`  Adopted; commitment window ${COMMITMENT_DAYS} days\n`);

// ── Step 3: Request attack mode ───────────────────────────────────────────────
console.log("[3/6] Requesting attack mode...");
await bc.requestAttackMode(signer, agreementAddress);
const stateAfterRequest = await bc.getAgreementState(signer, agreementAddress);
console.log(
  `  State: ${bc.AgreementState[stateAfterRequest]} (${Number(stateAfterRequest)})\n`,
);

// ── Step 4: Approve via the testnet MockRegistryModerator ─────────────────────
console.log("[4/6] Approving attack request via MockRegistryModerator...");
await bc.approveAttackRequest(signer, agreementAddress);
const stateAfterApproval = await bc.getAgreementState(signer, agreementAddress);
console.log(
  `  State: ${bc.AgreementState[stateAfterApproval]} (${Number(stateAfterApproval)})\n`,
);
if (stateAfterApproval !== bc.AgreementState.UnderAttack) {
  throw new Error(
    `Expected UNDER_ATTACK (3); got ${bc.AgreementState[stateAfterApproval]} ` +
      `(${Number(stateAfterApproval)})`,
  );
}

// ── Step 5: Whitehat deploys Attacker and drains the vault ────────────────────
console.log("[5/6] Deploying Attacker and executing the attack...");
const tokenContract = new Contract(tokenAddress, TokenArtifact.abi, signer);
const vaultBefore: bigint = await tokenContract["balanceOf"](vaultAddress);

const { attacker } = await withBlockBumper("Attacker", () =>
  ignition.deploy(AttackerModule, {
    parameters: {
      Attacker: {
        vault: vaultAddress,
        token: tokenAddress,
        recoveryAddress,
        bountyBps: BOUNTY_BPS,
      },
    },
  }),
);
const attackerAddress = await attacker.getAddress();
console.log(`  Attacker: ${attackerAddress}`);
if (!chainIsAutomining) {
  const attackerBI = findBuildInfoFor("src/Attacker.sol", "Attacker");
  const encodedArgs = ethers.AbiCoder.defaultAbiCoder().encode(
    ["address", "address", "address", "uint256"],
    [vaultAddress, tokenAddress, recoveryAddress, BOUNTY_BPS],
  );
  await bc.verifyContract({
    address: attackerAddress,
    contractFqn: attackerBI.inputFqn,
    compilerVersion: attackerBI.solcLongVersion,
    standardJsonInput: attackerBI.input,
    constructorArgs: encodedArgs,
    optimizationUsed: false,
    evmVersion: "cancun",
    runner: signer,
  });
}

await send("attack", attacker["attack"](ATTACK_SEED));

// ── Step 6: Final tally ───────────────────────────────────────────────────────
const vaultAfter: bigint = await tokenContract["balanceOf"](vaultAddress);
const bounty: bigint = await tokenContract["balanceOf"](signer.address);
const returned: bigint = await tokenContract["balanceOf"](recoveryAddress);

console.log("\n[6/6] Vault drained — final tally:");
console.log(`  Vault before:         ${Number(vaultBefore / 10n ** 18n)} tokens`);
console.log(`  Vault after:          ${Number(vaultAfter / 10n ** 18n)} tokens`);
console.log(`  Bounty kept:          ${Number(bounty / 10n ** 18n)} tokens`);
console.log(`  Returned to recovery: ${Number(returned / 10n ** 18n)} tokens`);
