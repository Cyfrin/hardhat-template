/// Find the Hardhat 3 build-info that produced a given contract.
/// Hardhat 3 names build-info files by hash, so we can't import them by path.

import * as fs from "node:fs";
import * as path from "node:path";

const BUILD_INFO_DIR = path.resolve("artifacts", "build-info");

export interface BuildInfo {
  solcLongVersion: string;
  input: object;
  /** Source name as it appears inside `input.sources` (e.g. "project/src/MockToken.sol"). */
  inputSourceName: string;
  /** User-facing contract FQN (e.g. "project/src/MockToken.sol:MockToken"). */
  inputFqn: string;
}

/**
 * Find the build-info that contains the given source path. Pass either the
 * project-relative path (e.g. "src/MockToken.sol") or the input form
 * ("project/src/MockToken.sol") — both are checked.
 */
export function findBuildInfoFor(sourcePath: string, contractName: string): BuildInfo {
  const candidates = [sourcePath, `project/${sourcePath}`];
  const files = fs
    .readdirSync(BUILD_INFO_DIR)
    .filter((f) => f.endsWith(".json") && !f.endsWith(".output.json"));

  for (const file of files) {
    const content = JSON.parse(
      fs.readFileSync(path.join(BUILD_INFO_DIR, file), "utf8"),
    );
    const sources: Record<string, unknown> = content.input?.sources ?? {};
    for (const inputSourceName of candidates) {
      if (inputSourceName in sources) {
        return {
          solcLongVersion: content.solcLongVersion,
          input: content.input,
          inputSourceName,
          inputFqn: `${inputSourceName}:${contractName}`,
        };
      }
    }
  }
  throw new Error(
    `No build-info found containing ${sourcePath}. Run \`npx hardhat compile\` first.`,
  );
}
