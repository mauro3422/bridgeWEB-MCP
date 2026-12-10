import { spawn, type ChildProcess } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { statSync } from "node:fs";

type Health = { service: string; status: string; profile?: string; [key: string]: unknown };
type Probe = () => Promise<unknown>;
export type QuietDeskSupervisorOptions = {
  probe: Probe;
  launch: () => ChildProcess;
  idleMs?: number;
  startupMs?: number;
  pollMs?: number;
  cooldownMs?: number;
};

function refused(error: unknown): boolean {
  return error instanceof Error &&
    (error as Error & { cause?: { code?: string } }).cause?.code === "ECONNREFUSED";
}

function validateHealth(value: unknown): Health {
  const h = value as Partial<Health> | null;
  if (!h || h.service !== "quietdesk" || h.status !== "ok") {
    throw new Error("QuietDesk health identity mismatch; refusing to start or replace an occupied endpoint.");
  }
  return h as Health;
}

/** One supervisor for the canonical Bridge runtime. Never owns pre-existing providers. */
export function createQuietDeskSupervisor(options: QuietDeskSupervisorOptions) {
  const idleMs = options.idleMs ?? 10 * 60_000;
  const startupMs = options.startupMs ?? 6_000;
  const pollMs = options.pollMs ?? 100;
  const cooldownMs = options.cooldownMs ?? 5_000;
  let worker: ChildProcess | undefined;
  let starting: Promise<Health> | undefined;
  let stopping: Promise<void> | undefined;
  let timer: NodeJS.Timeout | undefined;
  let inFlight = 0;
  let failureUntil = 0;
  let lastFailure = "";

  const clearIdle = () => { if (timer) clearTimeout(timer); timer = undefined; };
  const alive = (child: ChildProcess) => child.pid !== undefined && child.exitCode === null && child.signalCode === null;
  const stopOwned = async () => {
    if (stopping) return stopping;
    const child = worker;
    if (!child) return;
    stopping = (async () => {
      if (!alive(child)) return;
      await new Promise<void>((resolve, reject) => {
        const cleanup = () => { clearTimeout(deadline); child.off("exit", onExit); };
        const onExit = () => { cleanup(); resolve(); };
        const deadline = setTimeout(() => {
          cleanup();
          reject(new Error("QuietDesk owned worker stop unconfirmed; refusing duplicate startup."));
        }, 3_000);
        child.once("exit", onExit);
        if (child.connected) child.send({ type: "stop" }, () => {});
        if (child.connected) child.disconnect();
        if (!alive(child)) onExit();
      });
    })();
    try { await stopping; }
    finally {
      if (!alive(child) && worker === child) worker = undefined;
      stopping = undefined;
    }
  };
  const armIdle = () => {
    clearIdle();
    if (inFlight !== 0 || !worker || !alive(worker)) return;
    timer = setTimeout(() => { void stopOwned().catch(() => {}); }, idleMs);
    timer.unref();
  };

  const probe = async () => validateHealth(await options.probe());
  const ensure = async (allowStart: boolean): Promise<Health> => {
    if (stopping) await stopping;
    if (starting) return starting;
    try { return await probe(); }
    catch (error) {
      // Only a confirmed refused connection is an absent listener. No restart on
      // HTTP errors, slow responses, unexpected identity, or ambiguous failures.
      if (!refused(error)) throw error;
      if (!allowStart) throw new Error("QuietDesk is offline; obtain a fresh status and target observation before using a prior execution or capture token.");
    }
    if (starting) return starting;
    if (Date.now() < failureUntil) throw new Error("QuietDesk startup cooling down: " + lastFailure);
    starting = (async () => {
      // Another process could have become ready between the first probe and here.
      try { return await probe(); } catch (error) { if (!refused(error)) throw error; }
      let launched = worker;
      if (!launched || !alive(launched)) {
        launched = options.launch();
        worker = launched;
        const owned = launched;
        owned.once("exit", () => { if (worker === owned) worker = undefined; });
        owned.on("error", () => {});
      }
      const deadline = Date.now() + startupMs;
      while (Date.now() < deadline) {
        try { return await probe(); }
        catch (error) { if (!refused(error)) throw error; }
        if (!alive(launched)) break;
        await delay(pollMs);
      }
      throw new Error("QuietDesk daemon did not become ready before the startup deadline.");
    })();
    try { return await starting; }
    catch (error) {
      lastFailure = error instanceof Error ? error.message : "unknown error";
      failureUntil = Date.now() + cooldownMs;
      await stopOwned();
      throw error;
    } finally { starting = undefined; }
  };

  return {
    async run<T>(action: (health: Health) => Promise<T> | T, allowStart = true): Promise<T> {
      ++inFlight; clearIdle();
      try { return await action(await ensure(allowStart)); }
      finally { --inFlight; armIdle(); }
    },
    async close() { clearIdle(); await stopOwned(); },
  };
}

export type QuietDeskSupervisor = ReturnType<typeof createQuietDeskSupervisor>;

export function launchCanonicalQuietDeskWorker(port = 17819): ChildProcess {
  // This function is internal only: no caller-supplied path/command is exposed in MCP.
  if (process.platform !== "win32" || !Number.isInteger(port) || port < 1024 || port > 65535)
    throw new Error("QuietDesk autostart requires Windows and an allowed loopback port.");
  const binary = "D:\\Dev\\QuietDesk\\target\\debug\\quietdesk-daemon.exe";
  if (!statSync(binary, { throwIfNoEntry: false })?.isFile()) throw new Error("QuietDesk daemon binary missing: " + binary);
  const allowed = new Set(["SYSTEMROOT", "WINDIR", "COMSPEC", "PATH", "PATHEXT", "TEMP", "TMP", "LOCALAPPDATA", "APPDATA", "USERPROFILE", "USERNAME", "USERDOMAIN", "HOMEDRIVE", "HOMEPATH", "PROGRAMDATA", "PROCESSOR_ARCHITECTURE", "NUMBER_OF_PROCESSORS"]);
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => allowed.has(key.toUpperCase())));
  const child = spawn(process.execPath, [fileURLToPath(new URL("./quietdesk-daemon-worker.js", import.meta.url)), String(port)], {
    windowsHide: true, shell: false, env, stdio: ["ignore", "ignore", "ignore", "ipc"],
  });
  child.unref();
  child.channel?.unref();
  return child;
}
