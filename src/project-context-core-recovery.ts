import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {
  loadProjectContextModuleManifest,
  extractProjectContextSections,
  preflightMssrProjectContextWrite,
  upsertMarkdownSection,
} from "@mssr/core";
import { assertPathAllowed } from "./tools/shared/path.js";

const SHA256 = /^[0-9a-f]{64}$/i;
const ALLOWED_AUTHORITIES = new Set([
  ".mssr/PROJECT_CONTEXT.md",
  ".mssr/PROJECT_MEMORY.md",
  ".mssr/PROJECT_STATE.md",
]);
const sha256 = (text: string): string => crypto.createHash("sha256").update(text, "utf8").digest("hex");

/**
 * Narrow last-resort recovery for an *already over-budget* indexed MSSR core.
 * Deliberately does not require route context (which may be impossible to load).
 * Host callers must enforce normal filesystem authorization independently.
 */
export async function recoverOversizedProjectContextCore(input: {
  projectRoot: string;
  heading: string;
  content: string;
  expectedSha256: string;
}): Promise<Record<string, unknown>> {
  const projectRoot = path.resolve(input.projectRoot);
  assertPathAllowed(projectRoot, "write");
  if (!SHA256.test(input.expectedSha256)) throw new Error("Expected 64-character SHA-256 is mandatory.");
  if (!/^#{1,6}\s+\S/.test(input.heading) || input.heading.length > 160) throw new Error("Invalid core heading.");
  if (input.content.length > 20_000) throw new Error("Repair content is too large.");

  const found = await loadProjectContextModuleManifest(projectRoot);
  if (!found.found) throw new Error("A valid canonical MSSR manifest is required for core recovery.");
  const candidates = [];
  const canonicalRoot = await fs.realpath(projectRoot);
  for (const entry of found.manifest.core) {
    const rel = entry.source.path.replace(/\\/g, "/");
    const section = ALLOWED_AUTHORITIES.has(rel)
      && entry.source.sections?.length === 1
      && entry.source.sections[0] === input.heading;
    // Whole-file recovery is limited to a canonical Markdown knowledge file
    // with one heading, exclusive core ownership and no selectors.
    const whole = /^\.mssr\/knowledge\/(?:[a-z0-9_-]+\/)+[a-z0-9_-][a-z0-9_.-]*\.md$/i.test(rel)
      && !entry.source.sections?.length
      && Object.keys(entry.source).every((key) => key === "path" || key === "sections");
    if (!section && !whole) continue;
    const target = path.resolve(projectRoot, ...rel.split("/"));
    if (!target.startsWith(projectRoot + path.sep)) throw new Error("Unsafe core source path.");
    assertPathAllowed(target, "write");
    const actual = await fs.realpath(target);
    const relativeActual = path.relative(canonicalRoot, actual);
    if (relativeActual.startsWith("..") || path.isAbsolute(relativeActual)
      || relativeActual.replace(/\\/g, "/").toLowerCase() !== rel.toLowerCase()) {
      throw new Error("Unsafe redirected core source path.");
    }
    const existing = await fs.readFile(target, "utf8");
    if (whole) {
      const headings = existing.match(/^#{1,6}[ \t]+[^\r\n]+$/gm) ?? [];
      if (headings.length !== 1 || headings[0]!.trim() !== input.heading
        || (!existing.startsWith(input.heading + "\n") && !existing.startsWith(input.heading + "\r\n"))) continue;
      const sharing = [...found.manifest.core, ...found.manifest.modules].filter(
        (other) => other.source.path.replace(/\\/g, "/").toLowerCase() === rel.toLowerCase());
      if (sharing.length !== 1) throw new Error("Whole-file recovery requires exclusive core ownership.");
    }
    candidates.push({ entry, rel, target, existing, whole });
  }
  if (candidates.length !== 1) throw new Error("Repair must target one exact indexed core section or exclusive whole-file core.");
  const { entry: core, rel, target, existing, whole } = candidates[0]!;
  if (typeof core.maxChars !== "number") throw new Error("Emergency recovery requires an explicit indexed core byte budget.");
  const budget = core.maxChars;
  const beforeHash = sha256(existing);
  if (beforeHash !== input.expectedSha256.toLowerCase()) throw new Error("Concurrent core change: expectedSha256 does not match.");

  const beforeSelected = whole ? existing : extractProjectContextSections(existing, [input.heading]);
  const beforeBytes = Buffer.byteLength(beforeSelected, "utf8");
  if (beforeBytes <= budget) throw new Error("Recovery is permitted only when the selected core already exceeds its indexed budget.");

  const proposed = upsertMarkdownSection(existing, input.heading, input.content);
  if (proposed.created) throw new Error("Core section must already exist; recovery cannot create authorities.");
  if (whole && ((proposed.text.match(/^#{1,6}[ \t]+[^\r\n]+$/gm) ?? []).length !== 1
    || Buffer.byteLength(proposed.text, "utf8") > budget)) {
    throw new Error("Whole-file repair must retain one heading and fit the declared budget.");
  }
  const forecast = await preflightMssrProjectContextWrite({ projectRoot, targetPath: target, nextText: proposed.text });
  const nextEntry = forecast.affectedEntries.find((entry) => entry.entryId === core.id);
  // An emergency repair may leave an already oversized optional sibling unchanged.
  // Require exact selected-text equality and keep all other preflight gates.
  const unchangedOversizedSiblings = !whole
    && forecast.manifestStatus === "loaded"
    && forecast.growthBlockedEntries.length === 0
    && forecast.physicalSources.length === 0
    && forecast.affectedEntries.every((evaluation) => {
      if (!evaluation.exceeded) return true;
      if (evaluation.core || evaluation.entryId === core.id) return false;
      const sibling = found.manifest.modules.find((entry) => entry.id === evaluation.entryId);
      if (!sibling || sibling.required === true || sibling.source.path.replace(/\\/g, "/") !== rel
        || sibling.source.sections?.length !== 1
        || sibling.source.sections[0] === input.heading
        || sibling.segments?.length || sibling.references?.length) return false;
      const previous = extractProjectContextSections(existing, sibling.source.sections);
      const next = extractProjectContextSections(proposed.text, sibling.source.sections);
      return previous === next && Buffer.byteLength(previous, "utf8") === evaluation.selectedBytes;
    });
  if ((!forecast.contractValid && !unchangedOversizedSiblings) || !nextEntry
    || nextEntry.selectedBytes >= beforeBytes || nextEntry.selectedBytes > budget
    || (whole && forecast.affectedEntries.length !== 1)) {
    throw new Error("Recovery must shrink the selected core below its declared budget without regressing any other entry.");
  }

  // Resolve the exact core source again immediately before replacement.
  if (sha256(await fs.readFile(target, "utf8")) !== beforeHash) throw new Error("Concurrent core edit detected before write.");
  const afterHash = sha256(proposed.text);
  const tempPath = target + ".recovery-" + crypto.randomBytes(8).toString("hex") + ".tmp";
  try {
    await fs.writeFile(tempPath, proposed.text, { encoding: "utf8", flag: "wx" });
    if (sha256(await fs.readFile(target, "utf8")) !== beforeHash) throw new Error("Concurrent core edit detected at commit.");
    await fs.rename(tempPath, target);
    const readback = await fs.readFile(target, "utf8");
    if (sha256(readback) !== afterHash) throw new Error("Core recovery write verification failed.");
    const afterBytes = Buffer.byteLength(whole ? readback : extractProjectContextSections(readback, [input.heading]), "utf8");
    if (afterBytes > budget) throw new Error("Core remains over budget after write.");
    return {
      recovered: true,
      projectRoot,
      sourcePath: rel,
      entryId: core.id,
      heading: input.heading,
      beforeBytes,
      afterBytes,
      budgetBytes: budget,
      beforeSha256: beforeHash,
      afterSha256: afterHash,
      scope: whole ? "single-existing-overbudget-whole-file-core" : "single-existing-overbudget-core-section",
      manifestUnchanged: true,
      lifecycle: "recovery-only-no-normal-route-bypass",
    };
  } finally {
    await fs.rm(tempPath, { force: true }).catch(() => undefined);
  }
}
