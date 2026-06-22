/// @notice Utility: print the on-chain state of the signer's adopted Safe Harbor agreement.
///
/// Usage:
///   npm run check-state
///
/// States:
///   0 NOT_DEPLOYED        4 PROMOTION_REQUESTED
///   1 NEW_DEPLOYMENT      5 PRODUCTION
///   2 ATTACK_REQUESTED    6 CORRUPTED
///   3 UNDER_ATTACK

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

const state = await bc.getAgreementState(signer, agreementAddress);
console.log(`Agreement: ${agreementAddress}`);
console.log(`State:     ${bc.AgreementState[state]} (${Number(state)})`);
