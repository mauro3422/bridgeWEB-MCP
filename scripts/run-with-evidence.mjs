import { spawn } from "node:child_process";
import { closeSync, mkdirSync, openSync, renameSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";

const [root, label, sep, command, ...args] = process.argv.slice(2);
if (!root || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(label ?? "") || sep !== "--" || !command) {
  console.error("Usage: node scripts/run-with-evidence.mjs <evidence-root> <unique-run-id> -- <executable> [args...]");
  process.exit(64);
}
const parent = resolve(root);
mkdirSync(parent, { recursive: true });
const dir = join(parent, label);
// A retry must never overwrite the evidence of an earlier attempt.
mkdirSync(dir);
const persist = (name, data) => {
  const file = join(dir, name);
  const temporary = file + ".tmp";
  writeFileSync(temporary, JSON.stringify(data, null, 2) + "\n", { flag: "wx" });
  renameSync(temporary, file);
};
const startedAt = new Date().toISOString();
const base = { schemaVersion: 1, runId: label, startedAt, executable: basename(command) };
persist("start.json", { ...base, wrapperPid: process.pid, stdout: "stdout.log", stderr: "stderr.log" });
console.log("Evidence: " + dir);
const stdout = openSync(join(dir, "stdout.log"), "wx");
const stderr = openSync(join(dir, "stderr.log"), "wx");
const complete = (code, signal, launchError) => {
  const status = launchError ? "launch_failed" : signal ? "interrupted" : code === 0 ? "passed" : "failed";
  const receipt = { ...base, finishedAt: new Date().toISOString(), status, exitCode: code, signal };
  if (launchError) receipt.errorCode = launchError;
  persist("result.json", receipt);
  process.exitCode = Number.isInteger(code) ? code : 1;
};
let child;
try {
  try {
    child = spawn(command, args, { shell: false, windowsHide: true, stdio: ["ignore", stdout, stderr] });
  } catch (error) {
    complete(null, null, error.code ?? error.name);
  }
  if (child) {
    let launchError;
    child.on("error", (error) => { launchError = error.code ?? error.name; });
    child.once("spawn", () => persist("child.json", { childPid: child.pid }));
    // Windows can emit an unsigned native close status after a spawn error.
    // No executable ran in that case; preserve an explicit null exit code.
    child.once("close", (code, signal) => complete(launchError ? null : code, signal, launchError));
  }
} finally {
  closeSync(stdout);
  closeSync(stderr);
}
