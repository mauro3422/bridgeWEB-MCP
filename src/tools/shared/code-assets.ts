import path from "node:path";

// Internal call sites supply only fixed, reviewed code-relative asset names.
// The trusted launcher separates code and runtime roots. Legacy launchers
// retain cwd semantics; user-supplied tool paths still go through path policy.
export function bridgeCodeAsset(...segments: string[]): string {
  return path.resolve(process.env.BRIDGE_MCP_CODE_ROOT?.trim() || process.cwd(), ...segments);
}
