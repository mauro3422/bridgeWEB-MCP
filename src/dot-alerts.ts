import { execFile, type ExecFileException } from "node:child_process";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../scripts/dot_avisos.py", import.meta.url));
let nextCheck = 0;
let previous = "";
let repeatAfter = 0;

async function enabled(trace: string): Promise<boolean> {
  const file = resolve(process.env.BRIDGE_MCP_METRICS_DIR || "data", "dot-alertas", "destino.json");
  const binding = JSON.parse(await readFile(file, "utf8"));
  return binding.trace === trace && Number.isFinite(binding.expires) && binding.expires > Date.now();
}

// Explicit trace only. Never infer the recipient from a shared MCP session.
export async function dotAlerts(trace: unknown): Promise<unknown> {
  if (typeof trace !== "string" || !/^mssr-[a-zA-Z0-9_-]{6,100}$/.test(trace)) return;
  try {
    if (Date.now() < nextCheck || !(await enabled(trace)) || Date.now() < nextCheck) return;
    nextCheck = Date.now() + 30000;
    const output = await new Promise<string>((resolveOutput, reject) => {
      execFile("python", ["-I","-B",cli,"--bridge"], {
        windowsHide: true, timeout: 1800, maxBuffer: 16384, encoding: "utf8"
      }, (err, stdout) => err ? reject(err) : resolveOutput(stdout));
    });
    const data = JSON.parse(output);
    if (!data.pendientes || !Array.isArray(data.avisos) || !(await enabled(trace))) return;
    const key = trace + ":" + data.avisos.map((a: {id:string}) => a.id).join(",");
    if (key === previous && Date.now() < repeatAfter) return;
    previous = key;
    repeatAfter = Date.now() + 300000;
    return data;
  } catch {
    // Missing binding, unavailable metrics or slow disk must not fail a tool call.
    return;
  }
}

let lastSnapshotFailure = "";

function snapshotFailure(error: ExecFileException): string | null {
  // A timeout kill is expected under load and keeps the previous snapshot
  // visible in Sala; only persistent real failures deserve a diagnostic.
  if (error.killed) return null;
  const code = error.code === undefined ? "unknown" : String(error.code);
  const detail = error.message ? `: ${error.message.slice(0, 160)}` : "";
  return `${code}${detail}`;
}

/** Opt-in local monitor. Separate from message delivery and identity binding. */
let runningSnapshot = false;
async function snapshotTick(): Promise<void> {
  if (runningSnapshot) return;
  runningSnapshot = true;
  try {
    const box = resolve(process.env.BRIDGE_MCP_METRICS_DIR || "data", "dot-alertas");
    const config = JSON.parse(await readFile(resolve(box, "sala.json"), "utf8"));
    if (config.monitor !== true) return;
    await new Promise<void>(done => {
      execFile("python", ["-I","-B",cli,"--snapshot"], {
        windowsHide:true, timeout:20000, maxBuffer:65536
      }, err => {
        if (err) {
          const failure = snapshotFailure(err);
          if (failure && failure !== lastSnapshotFailure) {
            lastSnapshotFailure = failure;
            console.warn("[dot] snapshot", failure);
          }
        } else {
          lastSnapshotFailure = "";
        }
        done();
      });
    });
  } catch { /* Optional config absent. Sala indicates stale snapshots. */ }
  finally { runningSnapshot = false; }
}
if (process.argv[1] && /[\\/]http\.js$/.test(process.argv[1])) {
  setInterval(() => void snapshotTick(),60000).unref();
  setTimeout(() => void snapshotTick(),3000).unref();
}
