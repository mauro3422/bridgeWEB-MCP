import type { BridgeMetricsScope } from "./metrics.js";
import { waitForObservabilityPersistenceIdle } from "./observability-persistence.js";
import type { BridgeToolSchema } from "./tools/types.js";
import type { ToolAuditView } from "./tool-audit.js";
import type { MetricsVisualizationKind } from "./visualizations.js";

export type ObservabilityReadWorkerRequest =
  | { type: "observatory-query"; args: Record<string, unknown> }
  | {
      type: "metrics-tool";
      args: {
        read: "summary" | "recent" | "visualize";
        scope: BridgeMetricsScope;
        limit: number;
        chartKind?: MetricsVisualizationKind;
      };
    }
  | {
      type: "tool-audit";
      args: {
        tools: readonly BridgeToolSchema[];
        view: ToolAuditView;
        toolName?: string;
        scope: BridgeMetricsScope;
        days: number;
        limit: number;
      };
    };

export type ObservabilityReadDispatcher = (
  request: ObservabilityReadWorkerRequest,
) => Promise<Record<string, unknown>>;

let dispatcher: ObservabilityReadDispatcher | null = null;

export function setObservabilityReadDispatcher(next: ObservabilityReadDispatcher | null): void {
  dispatcher = next;
}

export function hasObservabilityReadDispatcher(): boolean {
  return dispatcher !== null;
}

export async function dispatchObservabilityRead<T>(
  request: ObservabilityReadWorkerRequest,
  fallback: () => T | Promise<T>,
  merge?: (value: Record<string, unknown>) => T,
): Promise<T> {
  if (!dispatcher) return fallback();
  // Prefer read-your-writes: wait briefly for queued overlay writes to become
  // visible to the shared read worker. A bounded timeout still dispatches so a
  // busy persistence queue never turns a read into an unbounded stall.
  await waitForObservabilityPersistenceIdle(2_000);
  const value = await dispatcher(request);
  return merge ? merge(value) : value as T;
}
