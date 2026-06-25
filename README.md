# Battlechain Starter — Hardhat

- [About](#about)
- [Getting Started](#getting-started)
  - [Requirements](#requirements)
  - [Installation](#installation)
- [The full flow in one command](#the-full-flow-in-one-command)
- [Step-by-step](#step-by-step)
  - [Protocol Role](#protocol-role)
  - [Whitehat Role](#whitehat-role)
  - [Utilities](#utilities)
- [Address tracking](#address-tracking)
- [Local development against a forked node](#local-development-against-a-forked-node)

# About

A starter repo for interacting with the BattleChain Safe Harbor protocol using
**Hardhat 3** + [`@cyfrin/battlechain-lib-js`](https://github.com/Cyfrin/battlechain-lib/tree/main/packages/battlechain-lib-js).
Deploys a vulnerable vault, creates a Safe Harbor agreement, requests + approves
attack mode (via the testnet `MockRegistryModerator`), and executes a whitehat
rescue — all wired up so you don't copy addresses between steps.

This is the JS/TS counterpart to [`cyfrin/vyper-template`](https://github.com/Cyfrin/vyper-template)
(Moccasin + Vyper + battlechain-lib-py).

# Getting Started

## Requirements

- [git](https://git-scm.com/book/en/v2/Getting-Started-Installing-Git)
- [Node.js](https://nodejs.org/) ≥ 22.13 — Hardhat 3 requires it.
  - `nvm install --lts && nvm use --lts`
- [just](https://github.com/casey/just) *(optional — every command is also available as `npm run …`)*

## Installation

```bash
git clone <MY_REPO>
cd <MY_REPO>
npm install
just build
```

For testnet runs, import your private key into Hardhat's encrypted keystore (once):
```bash
just import-key   # or: npx hardhat keystore set PRIVATE_KEY
```

# The full flow in one command

Local-first, no testnet required:

```bash
just all
```

(`just all` automatically forks BattleChain testnet locally so the BCDeployer,
Registry, AttackRegistry, and MockRegistryModerator are reachable.)

What this does, in a single in-process run:
1. Deploys `MockToken` (vanilla, via hardhat-ignition)
2. Deploys `VulnerableVault` via `BattleChainDeployer` (so the AttackRegistry registers it as top-level)
3. Seeds the vault with 1000 tokens
4. Creates + adopts a Safe Harbor agreement
5. Requests attack mode → state `ATTACK_REQUESTED` (2)
6. Self-approves via the permissionless testnet `MockRegistryModerator` → state `UNDER_ATTACK` (3)
7. Deploys `Attacker` and drains the vault via reentrancy
8. Splits the haul: 10% bounty to the whitehat, 90% returned to the recovery address

Expected output:

```
Vault before:         1000 tokens
Vault after:          0 tokens
Bounty kept:          1100 tokens
Returned to recovery: 1100 tokens
```

(In the demo, signer = whitehat = recovery, so both the 90% and the 10% land in
the same wallet. The Attacker also deposits a 100-token seed to bootstrap the
reentrancy, hence 1100 not 1000.)

For live testnet:

```bash
NETWORK=battlechain just all
# or: npx hardhat run scripts/all.ts --network battlechain
```

> **Re-running?** `just all`/`just setup` deploy fresh each time, but
> hardhat-ignition keeps a deployment journal and refuses a second run once a
> deployed contract's constructor arg changes (the redeployed `VulnerableVault`
> address feeds the `Attacker`), failing with
> `Attacker#Attacker: Argument at index 0 has been changed`. Run `just reset`
> first to clear local deployment state (`ignition/deployments/` + `.bc_deployments.json`).

# Step-by-step

If you'd rather walk through each step (recommended for the live testnet):

## Protocol Role

```bash
NETWORK=battlechain just setup                # Step 1: deploy + seed
NETWORK=battlechain just create-agreement     # Step 2: create + adopt agreement
NETWORK=battlechain just request-attack-mode  # Step 3: request attack mode
NETWORK=battlechain just approve-attack       # Step 4: self-approve via MockRegistryModerator
```

After `just setup`, verify on the explorer using the official `hardhat-verify`:
```bash
just verify-token <TOKEN_ADDRESS>
just verify-vault <VAULT_ADDRESS> <TOKEN_ADDRESS>
```

## Whitehat Role

```bash
RECOVERY_ADDRESS=0x... NETWORK=battlechain just attack
```

## Utilities

```bash
NETWORK=battlechain just check-state          # 2=ATTACK_REQUESTED, 3=UNDER_ATTACK
```

# Address tracking

Following Patrick's pattern in [`cyfrin/vyper-template`](https://github.com/Cyfrin/vyper-template),
this starter avoids copy-pasting addresses between steps using **two
deployment-tracking mechanisms**:

| Contract             | Tracked by                                      | Why                                                                                                                                                       |
| -------------------- | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MockToken`          | hardhat-ignition (`ignition/deployments/`)      | Vanilla deploy. Hardhat's official deployment tool.                                                                                                       |
| `Attacker`           | hardhat-ignition                                | Vanilla deploy.                                                                                                                                           |
| `VulnerableVault`    | `@cyfrin/battlechain-lib-js` (`.bc_deployments.json`)   | Must route through `BattleChainDeployer` so the `AttackRegistry` recognizes it as a top-level contract; the CREATE happens inside the deployer's call context, so hardhat-ignition can't see it. Same workaround moccasin's `deployments.db` uses for python. |
| Safe Harbor agreement| On-chain registry lookup                        | Comes back from a factory call; looked up via `BCSafeHarborRegistry.getAgreement(adopter)` where `adopter = signer.address`.                              |
| `RECOVERY_ADDRESS`   | `.env`                                          | The user's own wallet — not something a script can derive (only used by `attack.ts`).                                                                     |

# Local development against a forked node

The default network (`default`) is Hardhat's built-in in-process EDR-simulated
node. With `BATTLECHAIN_FORK=1`, it forks BattleChain testnet so the
`BCDeployer`, `Registry`, `AttackRegistry`, and `MockRegistryModerator` are all
reachable. The hardhat config also pins `chainId: 627` on the fork so the lib
resolves the canonical addresses without needing manual `setOverrides()`.

For multi-step flows that need persistent state across `npx hardhat run`
invocations:

```bash
# Terminal 1 — long-lived forked node
just node-fork    # BATTLECHAIN_FORK=1 npx hardhat node

# Terminal 2 — every step against the same node
NETWORK=localhost just setup
NETWORK=localhost just create-agreement
NETWORK=localhost just request-attack-mode
NETWORK=localhost just approve-attack
NETWORK=localhost just attack
```

For single-shot end-to-end testing, prefer `BATTLECHAIN_FORK=1 just all` — one
process, no terminal-juggling.
