/** Shared encoding for the bootstrap base payload and its MCP text presentation.
 * Host-added notices/latency metadata are outside the base responseChars count.
 * Debug and other modes retain readable indentation. */
export function serializeSkillContextPayload(value: unknown): string {
  const compact = value !== null && typeof value === "object" && !Array.isArray(value)
    && (value as Record<string, unknown>).responseMode === "compact";
  return JSON.stringify(value, null, compact ? undefined : 2);
}

export function jsonCharacterLength(value: unknown): number {
  return serializeSkillContextPayload(value).length;
}

export const bootstrapDiagnosticSections = ["timing", "guide-search", "skill-accounting"] as const;
export type BootstrapDiagnosticSection = typeof bootstrapDiagnosticSections[number];

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : undefined;
}

/** Presentation only: never modify selection, delivered text, receipts, warnings or gates. */
export function projectBootstrapPresentation(
  payload: Record<string, unknown>,
  diagnostics: readonly BootstrapDiagnosticSection[] = [],
): Record<string, unknown> {
  const result = { ...payload };
  if (!diagnostics.includes("guide-search")) {
    const guide = asRecord(payload.workflowGuideRecommendation);
    if (guide) {
      const coverage = asRecord(guide.existingSkillCoverage);
      const pattern = asRecord(guide.reusablePattern);
      result.workflowGuideRecommendation = {
        recommendation: guide.recommendation ?? null,
        ...(Array.isArray(guide.guideWarnings) && guide.guideWarnings.length ? { guideWarnings: guide.guideWarnings } : {}),
        ...(Array.isArray(guide.matches) && guide.matches.length ? { matches: guide.matches } : {}),
        ...(pattern ? { reusablePattern: pattern.detected === false ? { detected: false } : pattern } : {}),
        ...(coverage ? { existingSkillCoverage: coverage.covered === false && coverage.warningCount === 0
          ? { covered: false } : coverage } : {}),
      };
    }
  }
  if (!diagnostics.includes("skill-accounting")) {
    const summary = asRecord(payload.contextAssembly);
    const rows = Array.isArray(summary?.skills) ? summary.skills : [];
    if (Array.isArray(payload.loaded) && rows.length) {
      result.loaded = payload.loaded.map((value) => {
        const item = asRecord(value);
        const identity = asRecord(item?.skill);
        const accounting = asRecord(item?.contextAssembly);
        if (!item || !identity || !accounting) return value;
        const matches = rows.map(asRecord).filter(row => row && row.name === identity.name
          && row.obligation === item.obligation && row.loaded === true);
        if (matches.length !== 1) return value;
        const shared = matches[0]!;
        const projected = { ...accounting };
        // Empty selected-module diagnostics add no evidence. Keep nonempty
        // selections and every lifecycle/receipt field.
        if (Array.isArray(projected.selectedModules) && projected.selectedModules.length === 0) {
          delete projected.selectedModules;
        }
        for (const key of ["coreCharsLoaded", "moduleCharsLoaded", "totalCharsLoaded",
          "retainedContextCharsSaved", "retainedUnits", "contextDeferred"]) {
          if (Object.hasOwn(accounting, key) && Object.hasOwn(shared, key)
            && JSON.stringify(accounting[key]) === JSON.stringify(shared[key])) delete projected[key];
        }
        return { ...item, contextAssembly: projected };
      });
    }
  }
  return result;
}

/** Add an exact serialized character count, including the responseChars field itself. */
export function withResponseChars<T extends Record<string, unknown>>(value: T): T & { responseChars: number } {
  let responseChars = 0;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const next = jsonCharacterLength({ ...value, responseChars });
    if (next === responseChars) break;
    responseChars = next;
  }
  return { ...value, responseChars };
}

/**
 * Attach one optional diagnostic field using the richest candidate that still
 * fits the serialized response envelope. If no candidate fits, preserve the
 * bounded base response instead of turning optional diagnostics into failure.
 */
export function withBestEffortOptionalResponseField<T extends Record<string, unknown>>(
  value: T,
  fieldName: string,
  candidates: readonly unknown[],
  maxEnvelopeChars: number,
): T & Record<string, unknown> & { responseChars: number } {
  for (const candidateValue of candidates) {
    const candidate = withResponseChars({ ...value, [fieldName]: candidateValue });
    if (candidate.responseChars <= maxEnvelopeChars) return candidate;
  }
  return withResponseChars(value);
}

export function skillContextNextAction(traceId: string, cursor: string): Record<string, unknown> {
  return {
    label: "Cargar la siguiente página de contexto requerida",
    toolName: "skill_context_next",
    arguments: { traceId, cursor },
    instruction: "Continúa inmediatamente con este cursor hasta status=complete antes de ejecutar una fase que dependa del contexto pendiente.",
  };
}

/**
 * Host-visible lifecycle gate returned only when the selected context chain is
 * complete. It makes the next checkpoint/close obligation explicit without
 * claiming that delivered context was used or that the task succeeded.
 */
export function skillContextCompletionGate(
  traceId: string,
  stage: string,
  postContextAction?: Readonly<Record<string, unknown>> | null,
): Record<string, unknown> {
  const hasPostContextAction = Boolean(postContextAction);
  return {
    contextChain: "complete",
    traceId,
    stage,
    automaticCheckpoint: false,
    automaticOutcome: false,
    nextRequiredAction: hasPostContextAction
      ? "execute-post-context-action-before-active-phase"
      : stage === "close"
        ? "finish-close-gates-then-record-one-truthful-outcome"
        : "execute-active-phase-then-record-phase-and-replan",
    ...(postContextAction ? { postContextAction } : {}),
    phaseCheckpointTemplate: {
      toolName: "mssr_trace_record",
      arguments: { traceId, eventType: "phase_completed", stage, status: "success" },
      instruction: "Use this template only after the active phase actually completes; add completedPhases and evidence fields supported by observable results.",
    },
    closureInstruction: hasPostContextAction
      ? "Execute postContextAction before dependent phase work. Then replan the same trace at verify/persist/close as applicable and record exactly one truthful outcome; context delivery alone is never success evidence."
      : "Before ending the task, replan the same trace at verify/persist/close as applicable and record exactly one truthful outcome. Context delivery alone is never success evidence.",
  };
}
