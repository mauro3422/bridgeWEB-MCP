import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const runner = fileURLToPath(new URL("./run-with-evidence.mjs", import.meta.url));
const root = mkdtempSync(join(tmpdir(), "bridge-evidence-"));
const json = (run, file) => JSON.parse(readFileSync(join(root, run, file), "utf8"));
const run = (id, command, ...args) => spawnSync(process.execPath, [runner, root, id, "--", command, ...args], { encoding: "utf8", timeout: 10000, windowsHide: true });
try {
  const success = run("pass", process.execPath, "-e", "console.log('stdout marker'); console.error('stderr marker')");
  assert.equal(success.status, 0, success.stderr);
  assert.equal(json("pass", "result.json").status, "passed");
  assert.equal(json("pass", "result.json").exitCode, 0);
  assert.ok(json("pass", "child.json").childPid > 0);
  assert.match(readFileSync(join(root, "pass", "stdout.log"), "utf8"), /stdout marker/);
  assert.match(readFileSync(join(root, "pass", "stderr.log"), "utf8"), /stderr marker/);
  assert.equal(existsSync(join(root, "pass", "result.json.tmp")), false);
  const prior = readFileSync(join(root, "pass", "result.json"));
  assert.notEqual(run("pass", process.execPath, "-e", "process.exit(9)").status, 0);
  assert.deepEqual(readFileSync(join(root, "pass", "result.json")), prior);
  const failure = run("fail", process.execPath, "-e", "process.exit(7)");
  assert.equal(failure.status, 7, failure.stderr);
  assert.equal(json("fail", "result.json").status, "failed");
  assert.equal(json("fail", "result.json").exitCode, 7);
  const missing = run("missing", join(root, "missing-executable-0000"));
  assert.equal(missing.status, 1, missing.stderr);
  assert.equal(json("missing", "result.json").status, "launch_failed");
  assert.equal(json("missing", "result.json").exitCode, null);
  const pendingDir = join(root, "pending");
  const pending = spawn(process.execPath, [
    runner, root, "pending", "--", process.execPath, "-e",
    "console.log('early line'); setTimeout(() => console.log('late line'), 2000)",
  ], { stdio: "ignore", windowsHide: true });
  const closed = once(pending, "close");
  let early = false;
  let noReceipt = false;
  for (let tries = 0; tries < 80; tries += 1) {
    const log = join(pendingDir, "stdout.log");
    if (existsSync(log) && readFileSync(log, "utf8").includes("early line")) {
      early = true;
      noReceipt = !existsSync(join(pendingDir, "result.json"));
      break;
    }
    await delay(20);
  }
  assert.deepEqual(await closed, [0, null]);
  assert.ok(early && noReceipt, "disk log must be visible before the receipt exists");
  assert.match(readFileSync(join(pendingDir, "stdout.log"), "utf8"), /late line/);
  assert.equal(json("pending", "result.json").status, "passed");
  console.log("5 evidence cases passed: success, failure, missing executable, no overwrite, recovery before completion.");
} finally {
  // Only removes this test's fresh, uniquely named temporary directory.
  rmSync(root, { recursive: true, force: true });
}
