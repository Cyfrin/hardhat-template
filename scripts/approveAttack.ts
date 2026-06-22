/// @notice Step 3.5 (DAO simulation): Approve your own attack-mode request via
/// the testnet `MockRegistryModerator` — moves the agreement state from
/// ATTACK_REQUESTED (2) to UNDER_ATTACK (3).
///
/// On testnet, the moderator is a permissionless contract. On mainnet,
/// approval is a real DAO governance action (this script will refuse to run).
///
/// Prerequisites:
///   Attack mode requested via: npm run request-attack-mode
///
/// Usage:
///   npm run approve-attack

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

const before = await bc.getAgreementState(signer, agreementAddress);
console.log(`Before approval — state: ${bc.AgreementState[before]} (${Number(before)})`);

await bc.approveAttackRequest(signer, agreementAddress);

const after = await bc.getAgreementState(signer, agreementAddress);
console.log(`After approval  — state: ${bc.AgreementState[after]} (${Number(after)})`);

if (after !== bc.AgreementState.UnderAttack) {
  throw new Error(
    `Expected state UNDER_ATTACK (3) but got ${bc.AgreementState[after]} (${Number(after)})`,
  );
}
console.log("Agreement is now UNDER_ATTACK — whitehats may engage.");
