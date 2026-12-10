import { existsSync, realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Prevent accidental full-profile entrypoint execution in a portable bundle.
// Not an OS sandbox: operators with local code access control the host.
export function assertPortableDistributionLaunch(): void {
  const root = fileURLToPath(new URL("../", import.meta.url));
  if (!existsSync(path.join(root, "portable-distribution.json"))) return;
  const same = (a: string, b: string) => {
    const normalize = (p: string) => process.platform === "win32" ? p.toLowerCase() : p;
    return normalize(realpathSync(a)) === normalize(realpathSync(b));
  };
  if (process.env.BRIDGE_MCP_TOOL_PROFILE !== "portable" ||
      !process.env.BRIDGE_MCP_CODE_ROOT || !same(process.env.BRIDGE_MCP_CODE_ROOT, root) ||
      !process.env.BRIDGE_MCP_PROJECT_ROOT || !same(process.env.BRIDGE_MCP_PROJECT_ROOT, process.cwd()) ||
      !process.env.BRIDGE_MCP_ALLOWED_ROOTS || !process.env.MSSR_STATE_ROOT) {
    throw new Error("Portable distribution requires scripts/start-portable.mjs and an operator-owned profile.");
  }
}
