/// @notice Step 2 (Protocol): Create a Safe Harbor agreement and adopt it.
///
/// Reads VulnerableVault address from @cyfrin/battlechain-lib-js's tracker
/// (.bc_deployments.json). No copy-pasting addresses between steps.
///
/// Prerequisites:
///   VulnerableVault deployed via: npm run setup
///
/// Usage:
///   npm run create-agreement

import { ethers } from "ethers";
import { network } from "hardhat";

import * as bc from "@cyfrin/battlechain-lib-js";

const COMMITMENT_WINDOW_DAYS = 30;
const BOUNTY_CAP_USD = 5_000_000n;

const { ethers: hethers } = await network.getOrCreate();

const [signer] = await hethers.getSigners();
const chainId = Number((await hethers.provider.getNetwork()).chainId);

const vaultAddress = bc.getTrackedAddress("VulnerableVault", chainId);
if (!vaultAddress) {
  throw new Error("VulnerableVault address not tracked — run `npm run setup` first.");
}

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
  ethers.concat([
    ethers.toUtf8Bytes("agreement-v1"),
    ethers.getBytes(signer.address),
  ]),
);

const agreementAddress = await bc.createAndAdoptAgreement(
  signer,
  details,
  signer.address,
  salt,
  { commitmentDays: COMMITMENT_WINDOW_DAYS },
);

console.log(`Agreement created: ${agreementAddress}`);
console.log(`Commitment window extended ${COMMITMENT_WINDOW_DAYS} days`);
console.log("Safe Harbor adopted — registered on-chain to your adopter address.");
