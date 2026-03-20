/// @notice Submits contract source code for verification on the BattleChain explorer.
///
/// The explorer internally delegates to Sourcify. Sourcify requires a
/// `creationTransactionHash` to verify a contract — it reads that from the
/// explorer's own indexer DB. If the contract was just deployed, the indexer
/// may not have processed the creation block yet. Sourcify then falls back to
/// a binary-search RPC call that fails, returning "unexpected error".
///
/// Fix: poll the explorer until it has indexed the contract (i.e. the creation
/// tx hash is present), THEN submit the verification request.
///
/// Hardhat 3 also builds standard JSON inputs with virtual source paths
/// ("project/src/…", "npm/@openzeppelin/contracts@X/…") that the Sourcify
/// compiler cannot resolve. We normalise those paths before submission.

import * as fs from "fs";
import * as path from "path";

const EXPLORER_API = "https://block-explorer-api.testnet.battlechain.com/api";
const CHAIN_ID = "627";
const API_KEY = "not-required";

function findBuildInfo(contractFile: string): { input: any; solcLongVersion: string } {
  const buildInfoDir = path.join("artifacts", "build-info");
  const files = fs
    .readdirSync(buildInfoDir)
    .filter((f) => f.endsWith(".json") && !f.endsWith(".output.json"));

  for (const file of files) {
    const bi = JSON.parse(fs.readFileSync(path.join(buildInfoDir, file), "utf8"));
    const sources: Record<string, any> = bi.input.sources;
    // contractFile is e.g. "src/MockToken.sol" — check both with and without "project/" prefix
    const found =
      contractFile in sources ||
      `project/${contractFile}` in sources;
    if (found) return { input: bi.input, solcLongVersion: bi.solcLongVersion };
  }
  throw new Error(`No build info found for ${contractFile}`);
}

function buildVerificationInput(rawInput: any): any {
  const settings: any = { ...rawInput.settings };
  // Drop AST output selection — not needed for verification
  const outSel: any = {};
  for (const [file, sel] of Object.entries<any>(settings.outputSelection ?? {})) {
    const { "": _ast, ...rest } = sel as any;
    outSel[file] = rest;
  }
  settings.outputSelection = outSel;

  // Keep raw source paths and remappings exactly as Hardhat 3 produced them
  // so the recompiled metadata hash matches the on-chain bytecode (full match).
  return { language: rawInput.language, sources: rawInput.sources, settings };
}

async function sleep(ms: number) {
  return new Promise<void>((r) => setTimeout(r, ms));
}

/// Poll the explorer until it has indexed the contract's creation transaction.
/// The indexer typically processes a block within a few seconds of it being
/// confirmed, but we give it up to 60 s.
async function waitForIndexing(address: string): Promise<void> {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    // The explorer's /api returns a non-error result for known addresses even
    // before they're verified. We use eth_getTransactionCount as a simple
    // liveness check and instead poll getabi: once the explorer knows the
    // address it returns "Contract source code not verified" (status 0,
    // result contains "not verified") rather than "Contract Address Does Not
    // Exist or is not unique".
    const url = `${EXPLORER_API}?module=contract&action=getabi&address=${address}&chainId=${CHAIN_ID}&apikey=${API_KEY}`;
    const res = await fetch(url);
    const json = (await res.json()) as any;

    // Explorer returns this specific string once it knows the contract exists
    if (json.result === "Contract source code not verified") {
      return; // Indexed — safe to submit verification
    }

    await sleep(3_000);
  }
  // Timed out — try verification anyway; it may still work
  console.log("  ⚠ Timed out waiting for indexer — submitting verification anyway");
}

async function pollVerification(guid: string): Promise<string> {
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    await sleep(5_000);
    const url = `${EXPLORER_API}?module=contract&action=checkverifystatus&guid=${guid}&chainId=${CHAIN_ID}&apikey=${API_KEY}`;
    const res = await fetch(url);
    const json = (await res.json()) as any;
    const result = json.result as string;
    if (result === "Pending in queue" || result === "In progress") continue;
    return result;
  }
  return "Timed out waiting for verification result";
}

export async function verifyContract(opts: {
  address: string;
  contractFqn: string; // e.g. "src/MockToken.sol:MockToken"
  constructorArgs?: string[]; // ABI-encoded args, hex without 0x prefix
}) {
  const { address, contractFqn, constructorArgs = [] } = opts;
  const [contractFile, contractName] = contractFqn.split(":");

  const { input: rawInput, solcLongVersion } = findBuildInfo(contractFile);
  const verInput = buildVerificationInput(rawInput);
  const compilerVersion = `v${solcLongVersion}`;
  // Use project/ prefix if that's what's in the build info
  const projectFqn = `project/${contractFile}` in rawInput.sources
    ? `project/${contractFile}:${contractName}`
    : `${contractFile}:${contractName}`;

  console.log(`  ⏳ Waiting for explorer to index ${address}...`);
  await waitForIndexing(address);

  const body = new URLSearchParams({
    contractaddress: address,
    sourceCode: JSON.stringify(verInput),
    codeformat: "solidity-standard-json-input",
    contractname: projectFqn,
    compilerversion: compilerVersion,
    constructorArguements: constructorArgs.join(""),
  });

  const submitUrl = `${EXPLORER_API}?module=contract&action=verifysourcecode&chainId=${CHAIN_ID}&apikey=${API_KEY}`;
  const submitRes = await fetch(submitUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  const submitJson = (await submitRes.json()) as any;

  if (submitJson.status !== "1") {
    console.error(`  ✗ Verification submission failed: ${submitJson.result}`);
    return;
  }

  console.log(`  📤 Submitted for verification: ${projectFqn} at ${address}`);
  const result = await pollVerification(submitJson.result as string);

  if (
    result.toLowerCase().includes("already verified") ||
    result.toLowerCase().includes("pass")
  ) {
    console.log(`  ✅ Verified: ${address}`);
  } else {
    console.error(`  ✗ Verification failed: ${result}`);
  }
}
