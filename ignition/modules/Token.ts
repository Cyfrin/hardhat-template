/// @notice Ignition module: deploys MockToken (vanilla, no BCDeployer).
///
/// Why ignition for this contract: MockToken doesn't need to be registered
/// with the AttackRegistry, so a normal deploy works. Hardhat-ignition's
/// deployment journal then tracks its address for downstream scripts.

import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

export default buildModule("Token", (m) => {
  const token = m.contract("MockToken");
  return { token };
});
