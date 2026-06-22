/// @notice Step 3 (Protocol): Submit the attack mode request for DAO review.
///
/// Looks up the signer's adopted agreement via the on-chain registry — no
/// AGREEMENT_ADDRESS needed in .env.
///
/// Prerequisites:
///   Safe Harbor agreement adopted via: npm run create-agreement
///
/// Usage:
///   npm run request-attack-mode
///
/// After running, wait for DAO approval. Check state with:
///   npm run check-state
///   # 2 = ATTACK_REQUESTED, 3 = UNDER_ATTACK (approved)

import { Contract } from "ethers";
import { network } from "hardhat";

import * as bc from "@cyfrin/battlechain-lib-js";

const { ethers: hethers } = await network.getOrCreate();

const [signer] = await hethers.getSigners();

const registry = new Contract(
  bc.TESTNET_REGISTRY,
  bc.REGISTRY_ABI as unknown as any[],
  signer,
);

const agreementAddress: string = await registry["getAgreement"](signer.address);
if (Number(BigInt(agreementAddress)) === 0) {
  throw new Error(
    `No Safe Harbor agreement adopted by ${signer.address}. Run \`npm run create-agreement\` first.`,
  );
}

await bc.requestAttackMode(signer, agreementAddress);

console.log(`Attack mode requested for agreement: ${agreementAddress}`);
console.log("State is now ATTACK_REQUESTED (2) — awaiting DAO approval.");
console.log("Once approved, state moves to UNDER_ATTACK (3).");
