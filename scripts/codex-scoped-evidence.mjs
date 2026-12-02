import { StringDecoder } from "node:string_decoder";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

const record = x => x !== null && typeof x === "object" && !Array.isArray(x) && (Object.getPrototypeOf(x) === Object.prototype || Object.getPrototypeOf(x) === null);
const scalar = x => x === null || typeof x === "boolean" || (typeof x === "string" && x.length <= 4096) || (typeof x === "number" && Number.isFinite(x));
export function validateExpectedCall(spec) {
  if (!record(spec) || Object.keys(spec).sort().join(",") !== "arguments,resultEquals" || !record(spec.arguments) || !record(spec.resultEquals)) throw Error("Expected call spec requires arguments and resultEquals objects");
  const args = Object.entries(spec.arguments), checks = Object.entries(spec.resultEquals);
  if (args.length > 32 || checks.length < 1 || checks.length > 32 || JSON.stringify(spec).length > 16384 || args.some(([k,v])=>!k || k.length>128 || !scalar(v)) || checks.some(([k,v])=>!k.startsWith("/") || k.length===1 || /~(?![01])/.test(k)||k.length>256||!scalar(v))) throw Error("Invalid expected call spec; bounded scalar arguments and JSON Pointer assertions required");
  return spec;
}
function readPointer(value, pointer) {
  for (const token of pointer.slice(1).split("/")) {
    const key = token.replace(/~1/g,"/").replace(/~0/g,"~");
    if (value === null || typeof value !== "object" || !Object.hasOwn(value,key)) return undefined;
    value = value[key];
  }
  return value;
}
function resultPayload(result) {
  if (record(result?.structured_content)) return result.structured_content;
  if (record(result?.structuredContent)) return result.structuredContent;
  if (!Array.isArray(result?.content) || result.content.length !== 1 || result.content[0]?.type !== "text" || typeof result.content[0].text !== "string") return undefined;
  try { const value=JSON.parse(result.content[0].text); return record(value)?value:undefined; } catch { return undefined; }
}

// Observe JSONL without retaining arguments, results, prompts, or messages.
// A completed MCP event is transport evidence, not domain-level correctness.
export function createCodexEvidence({ requiredTool, expectedCall, maxLineBytes = 8 * 1024 * 1024 } = {}) {
  if (expectedCall !== undefined && !requiredTool) throw Error("Expected call requires --require-tool");
  const spec = expectedCall === undefined ? null : validateExpectedCall(expectedCall);
  const expectedCallSpecSha256 = spec && createHash("sha256").update(JSON.stringify(spec)).digest("hex");
  if (requiredTool && !/^[A-Za-z0-9_-]+\/[A-Za-z0-9_.-]+$/.test(requiredTool)) throw Error("Expected --require-tool SERVER/TOOL");
  const [server, tool] = requiredTool?.split("/") ?? [];
  if (!Number.isSafeInteger(maxLineBytes) || maxLineBytes < 1 || maxLineBytes > 8 * 1024 * 1024) throw Error("Invalid JSONL line budget");
  const decoder = new StringDecoder("utf8");
  let line = "", lineBytes = 0, discarding = false, ended = false;
  let nativeThreadId = null, threadIdentityConflict = false;
  const metrics = { events: 0, malformedLines: 0, oversizedLines: 0, completedTurns: 0, turnsWithUsage: 0, turnFailures: 0,
    inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, mcpCallsCompleted: 0, mcpCallsFailed: 0,
    requiredToolCompleted: 0, requiredToolFailed: 0, commandCallsCompleted: 0, commandOutputBytes: 0, mcpResultBytes: 0, stderrBytes: 0 };
  const expected = { argumentsMatched: 0, resultMatched: 0, resultChecksPassed: 0, requiredResultBytes: 0 };
  const add = (key, n) => {
    if (!Number.isSafeInteger(n) || n < 0 || !Number.isSafeInteger(metrics[key] + n)) return false;
    metrics[key] += n;
    return true;
  };
  function consume(s) {
    if (!s.trim()) return;
    let event;
    try { event = JSON.parse(s); } catch { metrics.malformedLines++; return; }
    if (!event || typeof event.type !== "string") { metrics.malformedLines++; return; }
    metrics.events++;
    if (event.type === "thread.started") {
      const id = event.thread_id;
      if (typeof id !== "string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id) || (nativeThreadId !== null && nativeThreadId !== id.toLowerCase())) threadIdentityConflict = true;
      else nativeThreadId = id.toLowerCase();
    }
    if (event.type === "turn.failed") metrics.turnFailures++;
    if (event.type === "turn.completed") {
      metrics.completedTurns++;
      const u = event.usage;
      const fields = [["inputTokens", u?.input_tokens], ["cachedInputTokens", u?.cached_input_tokens], ["outputTokens", u?.output_tokens]];
      if (fields.every(([k, n]) => Number.isSafeInteger(n) && n >= 0 && Number.isSafeInteger(metrics[k] + n)) && u.cached_input_tokens <= u.input_tokens) {
        for (const [k,n] of fields) add(k,n);
        metrics.turnsWithUsage++;
      }
    }
    if (event.type !== "item.completed") return;
    const item = event.item;
    if (item?.type === "command_execution") {
      metrics.commandCallsCompleted++;
      if (typeof item.aggregated_output === "string") add("commandOutputBytes", Buffer.byteLength(item.aggregated_output));
    }
    if (item?.type !== "mcp_tool_call") return;
    const ok = item.status === "completed" && item.error == null && item.result != null && item.result.isError !== true && item.result.is_error !== true;
    metrics[ok ? "mcpCallsCompleted" : "mcpCallsFailed"]++;
    if (item.result != null) add("mcpResultBytes", Buffer.byteLength(JSON.stringify(item.result)));
    if (requiredTool && item.server === server && item.tool === tool) {
      metrics[ok ? "requiredToolCompleted" : "requiredToolFailed"]++;
      if (spec && ok) {
        expected.requiredResultBytes += Buffer.byteLength(JSON.stringify(item.result));
        if (isDeepStrictEqual(item.arguments,spec.arguments)) expected.argumentsMatched++;
        const payload = resultPayload(item.result);
        const checks = Object.entries(spec.resultEquals);
        const passed = checks.filter(([p,v])=>Object.is(readPointer(payload,p),v)).length;
        expected.resultChecksPassed += passed;
        if (passed === checks.length) expected.resultMatched++;
      }
    }
  }
  function feed(s) {
    for (const [i, part] of s.split("\n").entries()) {
      if (i) {
        if (!discarding) consume(line);
        line = ""; lineBytes = 0; discarding = false;
      }
      if (discarding) continue;
      const partBytes = Buffer.byteLength(part);
      if (lineBytes + partBytes > maxLineBytes) {
        metrics.oversizedLines++; line = ""; lineBytes = 0; discarding = true;
      } else { line += part; lineBytes += partBytes; }
    }
  }
  return {
    push(chunk) { if (ended) throw Error("Evidence already finished"); feed(decoder.write(chunk)); },
    stderr(chunk) { add("stderrBytes", chunk.length); },
    finish({ exitCode, signal = null }) {
      if (ended) throw Error("Evidence already finished");
      ended = true;
      feed(decoder.end());
      if (!discarding) consume(line);
      line = "";
      const complete = metrics.malformedLines === 0 && metrics.oversizedLines === 0;
      const toolGate = !requiredTool || (metrics.requiredToolCompleted > 0 && metrics.requiredToolFailed === 0);
      const assertionGate = !spec || (metrics.requiredToolCompleted === 1 && metrics.mcpCallsCompleted === 1 && metrics.mcpCallsFailed === 0 && metrics.commandCallsCompleted === 0 && expected.argumentsMatched === 1 && expected.resultMatched === 1);
      return { schema: "codex-scoped-evidence-v1", exitCode, signal, requiredTool: requiredTool ?? null,
        gatePassed: exitCode === 0 && signal === null && complete && metrics.completedTurns > 0 && metrics.turnFailures === 0 && toolGate && assertionGate,
        complete, usageCoverage: metrics.turnsWithUsage === metrics.completedTurns && metrics.completedTurns > 0,
        ...metrics, nativeThreadId: threadIdentityConflict ? null : nativeThreadId, threadIdentityStatus: threadIdentityConflict ? "conflict-or-invalid" : nativeThreadId ? "observed" : "unavailable", ...(spec ? {expectedCallSpecSha256, assertionGate, expectedResultChecks: Object.keys(spec.resultEquals).length, ...expected} : {}), uncachedInputTokens: metrics.inputTokens - metrics.cachedInputTokens,
        note: "Cumulative observed usage; serialized output bytes are not model input tokens. MCP completion alone is transport evidence; optional assertions verify only the specified fields." };
    }
  };
}
