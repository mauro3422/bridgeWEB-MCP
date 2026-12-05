# Recover long QA evidence after a Bridge interruption

On 2026-12-05 the Bridge watchdog recovered a running but unready HTTP process. A terminal entry alone was not enough to confirm the old QuietDesk linker's outcome. This runbook uses files outside the terminal session as evidence. It neither restarts Bridge nor assumes the child survives a restart.

For an approved command, run from the QA project's working directory. Allocate a fresh id to each attempt:

```powershell
node D:\Dev\bridge-mcp\scripts\run-with-evidence.mjs .qa-evidence quietdesk-native-build-001 -- cargo.exe build --offline -j 1
```

Use a local ignored or temporary evidence directory. The runner starts exactly the specified executable, with no shell, and does not write arguments to receipts. Logs may still contain whatever the executable prints; restrict access accordingly. The command retains the caller's working directory. To use a Windows shell script, invoke the appropriate interpreter executable explicitly and pass its normal arguments.

After the connection recovers, open the run directory from the original working directory:

- `start.json` identifies the attempt. `child.json` identifies the launched process when present.
- `stdout.log` and `stderr.log` are written on disk as the process runs. Read them without depending on a Bridge session ID.
- Only `result.json` confirms a final outcome. `passed` requires an observed exit code 0. If no result exists, report **unknown**; partial logs do not prove success. On an interrupted run, check process identity and relevant outputs before trying a new ID. Do not infer outcome from the existence of an old executable or from a live PID alone.
- The wrapper does not guarantee process survival, recover a historical log, or complete an MSSR handoff on its own. Link the receipt and relevant logs when recording the outcome.

Regression: `node scripts/test-run-with-evidence.mjs`.

## Investigating a local HTTP stall

On the isolated Bridge candidate, set `BRIDGE_MCP_HTTP_STALL_CHECKPOINT_DIR` to a local operator-controlled directory. The default is disabled. Each HTTP process atomically replaces its PID-named checkpoint about every two seconds. The watchdog validates its PID and process start time, samples it on the first failure and immediately before recovery, and saves a separate per-recovery record before stopping the old process. Keep the opt-in directory local and archive older records deliberately. An independent reader can inspect the last snapshot while the HTTP process is not responding. Compare its timestamp and PID to the watchdog's recovery evidence. Names, ages, and measured lag are correlation evidence, not proof of a culprit. No payloads, paths from tool calls, or command arguments are included.

Concurrent deep process-tree observations of the same PID and sample size share a single underlying Windows inspection. A later observation still obtains a fresh sample. Use lightweight status for normal polling and deep process inspection to investigate lack of progress. Neither change implies the original local HTTP outage was caused by a build or by process-tree polling.
