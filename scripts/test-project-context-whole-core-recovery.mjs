import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const sandbox = await fs.mkdtemp(path.join(os.tmpdir(), "bridge-whole-core-"));
process.env.BRIDGE_MCP_ALLOWED_ROOTS = [sandbox, process.cwd()].join(path.delimiter);
const { recoverOversizedProjectContextCore: recover } = await import("../src/project-context-core-recovery.ts");
const hash = value => crypto.createHash("sha256").update(value).digest("hex");
const heading = "# Lab governance";
const body = heading + "\n" + "x".repeat(290) + "\n";
const ref = ".mssr/knowledge/architecture/lab-governance.md";
let passed = 0;

async function fixture(name, options = {}) {
  const root = path.join(sandbox, name);
  const relative = options.ref ?? ref;
  const target = path.join(root, relative);
  const manifestPath = path.join(root, ".mssr/project-context.json");
  const core = { id: "lab-governance", kind: "context", description: "Mandatory lab governance", source: { path: relative }, maxChars: 200 };
  const manifest = { schemaVersion: 1, core: options.noncore ? [] : [core], modules: options.shared || options.noncore ? [{ ...core, id: "other-governance" }] : [] };
  if (options.ambiguous) {
    const second = { ...core, id: "second-governance", source: { path: ".mssr/knowledge/architecture/another.md" } };
    manifest.core.push(second);
    await fs.mkdir(path.join(root, ".mssr/knowledge/architecture"), { recursive: true });
    await fs.writeFile(path.join(root, second.source.path), body);
  }
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.mkdir(path.dirname(manifestPath), { recursive: true });
  const original = options.body ?? body;
  await fs.writeFile(target, original);
  await fs.writeFile(manifestPath, JSON.stringify(manifest));
  return { target, manifestPath, manifest, original, args: { projectRoot: root, heading, content: "Preserve canonical rules.", expectedSha256: hash(original) } };
}
async function denied(name, opts, args, pattern) {
  const f = await fixture(name, opts);
  await assert.rejects(() => recover({ ...f.args, ...args }), pattern);
  assert.equal(await fs.readFile(f.target, "utf8"), f.original);
  assert.deepEqual(JSON.parse(await fs.readFile(f.manifestPath, "utf8")), f.manifest);
  passed++;
}
try {
  const f = await fixture("valid");
  const result = await recover(f.args);
  assert.equal(result.recovered, true);
  assert.equal(result.scope, "single-existing-overbudget-whole-file-core");
  assert.equal(result.beforeBytes, Buffer.byteLength(body));
  assert.ok(result.afterBytes <= 200);
  assert.equal(result.afterSha256, hash(await fs.readFile(f.target, "utf8")));
  assert.deepEqual(JSON.parse(await fs.readFile(f.manifestPath, "utf8")), f.manifest);
  passed++;
  await assert.rejects(() => recover({ ...f.args, expectedSha256: result.afterSha256 }), /only when.*exceeds/);
  passed++;
  await denied("stale", {}, { expectedSha256: "0".repeat(64) }, /expectedSha256/);
  await denied("oversize", {}, { content: "y".repeat(220) }, /budget/);
  await denied("wrong-heading", {}, { heading: "# Unknown" }, /exact indexed/);
  await denied("noncore", { noncore: true }, {}, /exact indexed/);
  await denied("shared", { shared: true }, {}, /exclusive core ownership/);
  await denied("ambiguous", { ambiguous: true }, {}, /exact indexed/);
  await denied("multi-heading", { body: body + "## Other\nContent\n" }, {}, /exact indexed/);
  await denied("new-heading", {}, { content: "Short\n## New\nStuff" }, /one heading/);
  await denied("arbitrary-file", { ref: "docs/governance.md" }, {}, /exact indexed/);
  const section = await fixture("legacy-section", { ref: ".mssr/PROJECT_CONTEXT.md" });
  section.manifest.core[0].source.sections = [heading];
  await fs.writeFile(section.manifestPath, JSON.stringify(section.manifest));
  const old = await recover(section.args);
  assert.equal(old.scope, "single-existing-overbudget-core-section");
  passed++;
  console.log("Whole core recovery: " + passed + "/12 PASS");
} finally {
  await fs.rm(sandbox, { recursive: true, force: true, maxRetries: 4 });
}
