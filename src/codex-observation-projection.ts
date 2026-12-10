import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const execute = promisify(execFile);
const queryScript = fileURLToPath(new URL("../scripts/query-bridge-metrics.mjs", import.meta.url));
const MAX_CONCURRENT = 2;
let inFlight = 0;
type Query = { scope?: "active" | "all"; days?: number; limit?: number; traceId?: string; uncachedThreshold?: number };
function boundedInteger(value: number | undefined, fallback: number, max: number): number {
  if (value === undefined) return fallback;
  if (!Number.isSafeInteger(value) || value < 1 || value > max) throw new Error("Invalid Codex observation query bound");
  return value;
}

// Invoke the existing local reader off the MCP event loop. No shell, caller paths,
// raw output or database writes. Saturation/timeout is explicit, never empty success.
export async function queryCodexObservationProjection(input: Query = {}): Promise<Record<string, unknown>> {
  const scope = input.scope ?? "active";
  if (scope !== "active" && scope !== "all") throw new Error("Invalid Codex observation scope");
  const days = boundedInteger(input.days, 30, 365);
  const limit = Math.min(boundedInteger(input.limit, 12, 200), 20);
  if (input.traceId !== undefined && !/^[A-Za-z0-9._:-]{6,128}$/.test(input.traceId)) throw new Error("Invalid Codex observation traceId");
  if (input.uncachedThreshold !== undefined) boundedInteger(input.uncachedThreshold, 1, Number.MAX_SAFE_INTEGER);
  const base = { schema: "codex-observation-summary-v1", scope, days, traceId: input.traceId ?? null, learningInfluence: false, limit };
  if (inFlight >= MAX_CONCURRENT) return { ...base, status: "busy", totals: null };
  inFlight++;
  try {
    const { stdout } = await execute(process.execPath, [queryScript, "codex", String(limit), scope, String(days), input.uncachedThreshold === undefined ? "" : String(input.uncachedThreshold), input.traceId ?? ""], {
      timeout: 5000, maxBuffer: 64 * 1024, windowsHide: true, encoding: "utf8",
    });
    const value = JSON.parse(stdout) as Record<string, unknown>;
    if (!value || value.schema !== base.schema || value.scope !== scope || value.days !== days || value.traceId !== base.traceId || value.learningInfluence !== false || !["ready", "no-store", "epoch-unavailable"].includes(String(value.status))) throw new Error("Invalid projection response");
    return { ...value, limit };
  } catch {
    return { ...base, status: "unavailable", totals: null };
  } finally {
    inFlight--;
  }
}
