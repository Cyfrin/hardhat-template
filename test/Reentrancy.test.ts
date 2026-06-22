import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { network } from "hardhat";

const ONE = 10n ** 18n;

// Vault is pre-seeded by the deployer with 1000 tokens.
const VAULT_SEED = 1000n * ONE;
// Attacker deposits 100 tokens of its own as the reentrancy seed.
const SEED_AMOUNT = 100n * ONE;
// Bounty rate in basis points (1000 bps = 10%).
const BOUNTY_BPS = 1000n;

// The attacker drains everything the vault holds: the deployer's 1000 plus
// its own 100 seed = 1100 tokens.
const TOTAL_DRAINED = VAULT_SEED + SEED_AMOUNT; // 1100e18
// Bounty kept by the attack owner (deployer): total * bps / 10000 = 110e18.
const EXPECTED_BOUNTY = (TOTAL_DRAINED * BOUNTY_BPS) / 10_000n; // 110e18
// Remainder returned to the recovery address: 1100 - 110 = 990e18.
const EXPECTED_RECOVERED = TOTAL_DRAINED - EXPECTED_BOUNTY; // 990e18

describe("VulnerableVault reentrancy", () => {
  it("drains the vault and distributes funds per Safe Harbor terms", async () => {
    const { ethers } = await network.getOrCreate();
    const [deployer, recovery] = await ethers.getSigners();

    const token = await ethers.deployContract("MockToken");
    await token.waitForDeployment();
    const tokenAddress = await token.getAddress();

    const vault = await ethers.deployContract("VulnerableVault", [tokenAddress]);
    await vault.waitForDeployment();
    const vaultAddress = await vault.getAddress();

    // Seed the vault: deployer mints, approves, and deposits VAULT_SEED.
    await (await token.mint(deployer.address, VAULT_SEED)).wait();
    await (await token.approve(vaultAddress, VAULT_SEED)).wait();
    await (await vault.deposit(VAULT_SEED)).wait();
    assert.equal(await token.balanceOf(vaultAddress), VAULT_SEED);

    // Deploy the attacker with a distinct recovery address.
    const attacker = await ethers.deployContract("Attacker", [
      vaultAddress,
      tokenAddress,
      recovery.address,
      BOUNTY_BPS,
    ]);
    await attacker.waitForDeployment();

    // Execute the reentrancy attack.
    await (await attacker.attack(SEED_AMOUNT)).wait();

    // Vault is fully drained.
    assert.equal(await token.balanceOf(vaultAddress), 0n);
    // Recovery address receives the protocol's funds minus the bounty.
    assert.equal(await token.balanceOf(recovery.address), EXPECTED_RECOVERED);
    // Deployer (attack OWNER) ends with exactly the bounty: it minted and fully
    // deposited VAULT_SEED (net 0), then collected EXPECTED_BOUNTY back.
    assert.equal(await token.balanceOf(deployer.address), EXPECTED_BOUNTY);
  });
});
