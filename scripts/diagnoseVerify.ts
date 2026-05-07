/// @notice Diagnostic: compare locally-compiled bytecode with deployed bytecode
/// for a given address, helping diagnose verification mismatches.
///
/// Usage:
///   npx hardhat run scripts/diagnoseVerify.ts --network battlechain -- <ADDRESS> <ARTIFACT_PATH>
/// Example:
///   npx hardhat run scripts/diagnoseVerify.ts --network battlechain -- \
///     0x5d6e... artifacts/src/MockToken.sol/MockToken.json

import * as fs from "node:fs";
import { network } from "hardhat";

const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const [address, artifactPath] = args;

if (!address || !artifactPath) {
  console.error("Usage: ... -- <ADDRESS> <ARTIFACT_PATH>");
  process.exit(1);
}

const { ethers: hethers } = await network.getOrCreate();
const onchain = (await hethers.provider.getCode(address)).slice(2); // strip 0x
const artifact = JSON.parse(fs.readFileSync(artifactPath, "utf8"));
const local = (artifact.deployedBytecode ?? artifact.evm?.deployedBytecode?.object ?? "").replace(
  /^0x/,
  "",
);

console.log(`On-chain bytecode length:   ${onchain.length / 2} bytes`);
console.log(`Local artifact length:      ${local.length / 2} bytes`);
console.log(`Difference:                 ${onchain.length / 2 - local.length / 2} bytes\n`);

const minLen = Math.min(onchain.length, local.length);
let firstDiff = -1;
for (let i = 0; i < minLen; i++) {
  if (onchain[i] !== local[i]) {
    firstDiff = i;
    break;
  }
}

if (firstDiff === -1 && onchain.length === local.length) {
  console.log("✅ Bytecodes are identical.");
} else if (firstDiff === -1) {
  console.log(`Bytecodes match for the first ${minLen / 2} bytes; lengths differ at the tail.`);
  const longer = onchain.length > local.length ? "on-chain" : "local";
  const tail = (onchain.length > local.length ? onchain : local).slice(minLen);
  console.log(`Trailing bytes (${longer}, ${tail.length / 2} bytes):`);
  console.log(`  ${tail.match(/.{1,64}/g)?.[0] ?? tail}...`);
} else {
  const offset = firstDiff / 2;
  console.log(`First byte difference at offset ${offset} (0x${offset.toString(16)}):`);
  const window = 32;
  const start = Math.max(0, firstDiff - window);
  const end = Math.min(minLen, firstDiff + window);
  console.log(`  on-chain: ${onchain.slice(start, end)}`);
  console.log(`  local:    ${local.slice(start, end)}`);
}

// Inspect metadata trailer (last 2 bytes encode length).
function metadataTrailer(bytecode: string): { lenBytes: number; trailer: string } | null {
  if (bytecode.length < 4) return null;
  const lenHex = bytecode.slice(-4);
  const lenBytes = parseInt(lenHex, 16);
  if (lenBytes * 2 + 4 > bytecode.length) return null;
  const trailerStart = bytecode.length - lenBytes * 2 - 4;
  return {
    lenBytes,
    trailer: bytecode.slice(trailerStart, bytecode.length - 4),
  };
}

const onchainMeta = metadataTrailer(onchain);
const localMeta = metadataTrailer(local);
if (onchainMeta && localMeta) {
  console.log(`\nMetadata trailer (CBOR):`);
  console.log(`  on-chain: ${onchainMeta.lenBytes} bytes — ${onchainMeta.trailer.slice(0, 80)}...`);
  console.log(`  local:    ${localMeta.lenBytes} bytes — ${localMeta.trailer.slice(0, 80)}...`);
  if (onchainMeta.lenBytes !== localMeta.lenBytes) {
    console.log(`  ⚠ Metadata trailer length differs by ${onchainMeta.lenBytes - localMeta.lenBytes} bytes.`);
  }
}
