set dotenv-load

# Import your private key into Hardhat's encrypted keystore (run once)
import-key:
    npx hardhat keystore set PRIVATE_KEY

# Compile contracts
build:
    npx hardhat compile

# Step 1: Deploy MockToken + VulnerableVault, seed the vault
# Copy TOKEN_ADDRESS and VAULT_ADDRESS from output into .env
setup:
    npx hardhat --network battlechain run scripts/setup.ts

# Step 2: Create Safe Harbor agreement (requires VAULT_ADDRESS in .env)
# Copy AGREEMENT_ADDRESS from output into .env
create-agreement:
    npx hardhat --network battlechain run scripts/createAgreement.ts

# Step 3: Request attack mode (requires AGREEMENT_ADDRESS in .env)
request-attack-mode:
    npx hardhat --network battlechain run scripts/requestAttackMode.ts

# Step 4: Execute the attack (requires DAO approval first)
attack:
    npx hardhat --network battlechain run scripts/attack.ts

# Check agreement state (2=ATTACK_REQUESTED, 3=UNDER_ATTACK)
check-state:
    cast call $ATTACK_REGISTRY "getAgreementState(address)(uint8)" $AGREEMENT_ADDRESS \
        --rpc-url https://testnet.battlechain.com:3051
