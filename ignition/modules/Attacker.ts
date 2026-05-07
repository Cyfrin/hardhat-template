/// @notice Ignition module: deploys the Attacker contract.
///
/// Constructor takes (vault, token, recoveryAddress, bountyBps). All four
/// are passed in as parameters so the script can wire them up at deploy time.

import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

export default buildModule("Attacker", (m) => {
  const vault = m.getParameter<string>("vault");
  const token = m.getParameter<string>("token");
  const recoveryAddress = m.getParameter<string>("recoveryAddress");
  const bountyBps = m.getParameter<bigint>("bountyBps", 1_000n);

  const attacker = m.contract("Attacker", [vault, token, recoveryAddress, bountyBps]);
  return { attacker };
});
