set dotenv-load

# Network selection: defaults to "default" (in-process, set BATTLECHAIN_FORK=1
# to fork testnet). Override with NETWORK=battlechain for live testnet, or
# NETWORK=localhost when running against `just node-fork` in another shell.
NETWORK := env_var_or_default('NETWORK', 'default')

# Import your private key into Hardhat's encrypted keystore (run once)
import-key:
    npx hardhat keystore set PRIVATE_KEY

# Compile contracts
build:
    npx hardhat compile

# Run the Node.js (node:test) test suite in the in-process edr network.
test:
    npx hardhat test nodejs

# Step 1: Deploy MockToken (via hardhat-ignition) + VulnerableVault (via BCDeployer);
# seed the vault. Vault address tracked in .bc_deployments.json.
setup:
    npx hardhat run scripts/setup.ts --network {{NETWORK}}

# Step 2: Create + adopt Safe Harbor agreement.
create-agreement:
    npx hardhat run scripts/createAgreement.ts --network {{NETWORK}}

# Step 3: Request attack mode (transitions agreement to ATTACK_REQUESTED).
request-attack-mode:
    npx hardhat run scripts/requestAttackMode.ts --network {{NETWORK}}

# Step 4: Self-approve via testnet MockRegistryModerator
# (transitions to UNDER_ATTACK). Permissionless on testnet.
approve-attack:
    npx hardhat run scripts/approveAttack.ts --network {{NETWORK}}

# Step 5: Whitehat — deploy Attacker and drain the vault.
attack:
    npx hardhat run scripts/attack.ts --network {{NETWORK}}

# Utility: print the on-chain state of the signer's adopted agreement.
check-state:
    npx hardhat run scripts/checkState.ts --network {{NETWORK}}

# Run the full flow end-to-end in a single process. Always forks BattleChain
# testnet when NETWORK=default so the BCDeployer / Registry / AttackRegistry /
# MockRegistryModerator are reachable locally — that's what makes the demo
# self-contained. BATTLECHAIN_FORK is harmless when NETWORK points elsewhere.
# For testnet: NETWORK=battlechain just all
all:
    BATTLECHAIN_FORK=1 npx hardhat run scripts/all.ts --network {{NETWORK}}

# Clear local deployment state so the flow can be re-run from scratch.
# hardhat-ignition keys deployments by a fixed ID and refuses to reconcile when
# a constructor arg changes between runs — e.g. the redeployed VulnerableVault
# address that feeds the Attacker — failing with
# "Attacker#Attacker: Argument at index 0 has been changed". Run this between runs.
reset:
    rm -rf ignition/deployments .bc_deployments.json

# Verify deployed contracts via hardhat-verify (requires the addresses)
verify-token ADDR:
    npx hardhat verify --network battlechain {{ADDR}}

verify-vault ADDR TOKEN:
    npx hardhat verify --network battlechain {{ADDR}} {{TOKEN}}

# Run a long-lived local node forking BattleChain testnet (for multi-step
# local dev with NETWORK=localhost).
node-fork:
    BATTLECHAIN_FORK=1 npx hardhat node
