import { spawn } from "node:child_process";
import path from "node:path";

// Dedicated Bridge-owned process. IPC disconnect also occurs if Bridge exits
// abruptly; never searches by process name or stops an external provider.
const root = "D:\\Dev\\QuietDesk";
const port = Number(process.argv[2]);
if (process.platform !== "win32" || !process.send || !process.connected ||
    !Number.isInteger(port) || port < 1024 || port > 65535) process.exit(2);
const env = { ...process.env };
for (const key of Object.keys(env)) if (key.toUpperCase().startsWith("QUIETDESK_")) delete env[key];
env.QUIETDESK_ADDR = "127.0.0.1:" + port;
env.QUIETDESK_PROFILE = "full";
const child = spawn(path.win32.join(root, "target", "debug", "quietdesk-daemon.exe"), [], {
  cwd: root, env, windowsHide: true, stdio: "ignore", shell: false,
});
let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  if (child.exitCode === null && child.signalCode === null) child.kill();
}
process.on("disconnect", stop);
process.on("message", (message) => { if ((message as { type?: string } | null)?.type === "stop") stop(); });
process.on("SIGTERM", stop);
child.on("error", () => { process.exit(1); });
child.once("exit", (code) => { process.exit(stopping ? 0 : code ?? 1); });
if (!process.connected) stop();
