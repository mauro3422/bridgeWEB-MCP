import os from "node:os";
import { execFile } from "node:child_process";

export const HOST_RESOURCE_SAMPLE_INTERVAL_MS = 300_000;
const GROUPS = ["edge", "desktop", "codex-other", "bridge", "project-mcp", "webview-other"] as const;
type Group = typeof GROUPS[number];
type ResourceGroup = { group: Group; count: number; workingSetBytes: number; privateCommitBytes: number };
export type HostResourceSample = {
  schemaVersion: 1;
  observedAt: string;
  status: "ready" | "unavailable" | "unsupported";
  physicalTotalBytes: number;
  physicalFreeBytes: number;
  commitPercent: number | null;
  pageReadsPerSec: number | null;
  groups: ResourceGroup[];
  collectionMs: number;
  failureReason?: "timeout" | "spawn-error" | "output-limit" | "nonzero-exit" | "invalid-json" | "invalid-projection";
  advisoryOnly: true;
  semantics: "working-set-sum-may-share-pages;private-commit-not-resident;heuristic-disjoint-groups";
};
type RawResourceSample = { groups?: unknown; commitPercent?: unknown; pageReadsPerSec?: unknown };
const isCount = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
const boundedMetric = (v: unknown): number | null => isCount(v) ? v : null;
const record = (v: unknown): Record<string, unknown> | null => v !== null && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null;

export function projectHostResources(raw: unknown, host: {
  observedAt: string; physicalTotalBytes: number; physicalFreeBytes: number; collectionMs: number;
}, unavailableStatus: "unavailable" | "unsupported" = "unavailable"): HostResourceSample {
  const base: HostResourceSample = { schemaVersion: 1, ...host, status: unavailableStatus, commitPercent: null, pageReadsPerSec: null, groups: [], advisoryOnly: true,
    semantics: "working-set-sum-may-share-pages;private-commit-not-resident;heuristic-disjoint-groups" };
  const value = record(raw) as RawResourceSample | null;
  if (!value || !Array.isArray(value.groups) || value.groups.length > GROUPS.length) return base;
  const seen = new Set<Group>();
  const groups: ResourceGroup[] = [];
  for (const item of value.groups) {
    const row = record(item);
    if (!row || !GROUPS.includes(row.group as Group) || seen.has(row.group as Group) ||
        !isCount(row.count) || row.count < 1 || !isCount(row.workingSetBytes) || !isCount(row.privateCommitBytes)) return base;
    const group = row.group as Group;
    seen.add(group);
    groups.push({ group, count: row.count, workingSetBytes: row.workingSetBytes, privateCommitBytes: row.privateCommitBytes });
  }
  return { ...base, status: "ready", groups: groups.sort((a,b) => GROUPS.indexOf(a.group)-GROUPS.indexOf(b.group)),
    commitPercent: boundedMetric(value.commitPercent), pageReadsPerSec: boundedMetric(value.pageReadsPerSec) };
}

// Classification runs locally in one bounded CIM query. No PID, command line,
// path, browser title or prompt leaves the collector. Groups are disjoint.
// This is an observation, not an admission-control or process-management rule.
function windowsScript(bridgePid: number): string {
  return [
    "$ErrorActionPreference='Stop'",
    "$all=@(Get-CimInstance Win32_Process -Property Name,ProcessId,ParentProcessId,CreationDate,CommandLine,WorkingSetSize,PrivatePageCount)",
    "$byId=@{};foreach($x in $all){$byId[[int]$x.ProcessId]=$x}",
    "$rows=@(foreach($x in $all){",
    "if($x.ProcessId -eq $PID){continue}",
    "$n=$x.Name.ToLower();$q=$x;$chain=@()",
    "for($i=0;$i -lt 16 -and $q;$i++){ $chain+= $q.Name.ToLower();$parent=$byId[[int]$q.ParentProcessId];if(!$parent -or !$parent.CreationDate -or !$q.CreationDate -or $parent.CreationDate -gt $q.CreationDate){break};$q=$parent }",
    "$cat=$null",
    [`if($x.ProcessId -eq ${bridgePid}){$cat='bridge'}`,
      "elseif($chain -contains 'chatgpt.exe'){$cat='desktop'}",
      "elseif($chain -contains 'msedge.exe'){$cat='edge'}",
      "elseif($chain -contains 'codex.exe' -or ($n -eq 'node.exe' -and $x.CommandLine -match 'codex[.]js')){$cat='codex-other'}",
      "elseif(($n -eq 'node.exe' -or $n -match '^python(w)?[.]exe$') -and $x.CommandLine -match 'bridge-mcp|bambu-studio-mcp|blender-mcp|mssr|mauroprime'){$cat='project-mcp'}",
      "elseif($n -eq 'msedgewebview2.exe'){$cat='webview-other'}"].join(" "),
    "if($cat){if($null -eq $x.WorkingSetSize -or $null -eq $x.PrivatePageCount){throw 'resource-metric-unavailable'};[pscustomobject]@{group=$cat;ws=[int64]$x.WorkingSetSize;private=[int64]$x.PrivatePageCount}}",
    "})",
    "$groups=@($rows|Group-Object group|ForEach-Object{[pscustomobject]@{group=$_.Name;count=$_.Count;workingSetBytes=[int64](($_.Group|Measure-Object ws -Sum).Sum);privateCommitBytes=[int64](($_.Group|Measure-Object private -Sum).Sum)}})",
    "$commit=$null;$reads=$null;try{$m=Get-CimInstance Win32_PerfFormattedData_PerfOS_Memory -Property PercentCommittedBytesInUse,PageReadsPersec;if($null -ne $m.PercentCommittedBytesInUse){$commit=[int64]$m.PercentCommittedBytesInUse};if($null -ne $m.PageReadsPersec){$reads=[int64]$m.PageReadsPersec}}catch{}",
    "[pscustomobject]@{groups=$groups;commitPercent=$commit;pageReadsPerSec=$reads}|ConvertTo-Json -Compress -Depth 4",
  ].join(";");
}

export async function collectHostResources(): Promise<HostResourceSample> {
  const start = performance.now();
  const host = () => ({ observedAt: new Date().toISOString(), physicalTotalBytes: os.totalmem(), physicalFreeBytes: os.freemem(), collectionMs: Math.round(performance.now()-start) });
  if (process.platform !== "win32") return projectHostResources(null, host(), "unsupported");
  return await new Promise(resolve => {
    execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", windowsScript(process.pid)],
      { windowsHide: true, timeout: 8000, maxBuffer: 16_384 }, (error, stdout) => {
        if (error) {
          const failureReason = error.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER" ? "output-limit" : error.killed ? "timeout" : typeof error.code === "number" ? "nonzero-exit" : "spawn-error";
          resolve({ ...projectHostResources(null, host()), failureReason }); return;
        }
        try {
          const sample = projectHostResources(JSON.parse(stdout), host());
          resolve(sample.status === "ready" ? sample : { ...sample, failureReason: "invalid-projection" });
        } catch { resolve({ ...projectHostResources(null, host()), failureReason: "invalid-json" }); }
      });
  });
}

// Reuses the existing runtime-health scheduler; cache failures too and never
// launch overlapping samplers. Retain original observation timestamp.
export function createHostResourceSampler(collect = collectHostResources, now = Date.now, intervalMs = HOST_RESOURCE_SAMPLE_INTERVAL_MS) {
  let cached: HostResourceSample | null = null;
  let nextAt = -Infinity;
  let inFlight: Promise<HostResourceSample> | null = null;
  return async (): Promise<HostResourceSample> => {
    if (inFlight) return inFlight;
    if (cached && now() < nextAt) return cached;
    nextAt = now() + intervalMs;
    inFlight = Promise.resolve().then(collect).then(sample => {
      cached = sample;
      return sample;
    }).finally(() => { inFlight = null; });
    return inFlight;
  };
}
export const observeHostResources = createHostResourceSampler();
