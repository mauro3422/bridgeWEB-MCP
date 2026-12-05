// Bounded, process-local correlation evidence. Overlap is not causation.
// Never collect request arguments, paths, task/session IDs, SQL text or errors.
type Activity = { name: string; kind: "tool" | "sync"; start: number; end?: number };
type Cpu = { user: number; system: number };
type Clock = {
  now: () => number;
  wallNow: () => string;
  processCpu: () => Cpu;
  threadCpu: () => Cpu | null;
};
const defaultClock: Clock = {
  now: () => performance.now(),
  wallNow: () => new Date().toISOString(),
  processCpu: () => process.cpuUsage(),
  // Optional Node 23+ capability; older @types/node do not declare it.
  threadCpu: () => (process as typeof process & { threadCpuUsage?: () => Cpu }).threadCpuUsage?.() ?? null,
};
const MAX_ACTIVE = 128;
const MAX_RECENT = 32;
const MAX_STALLS = 8;
const MIN_COMPLETED_MS = 20;
const round = (n: number) => Math.round(Math.max(0, n) * 100) / 100;
const cpuDelta = (before: Cpu | null, after: Cpu | null) =>
  before && after ? round((after.user + after.system - before.user - before.system) / 1000) : null;

export function createRuntimeActivity(clock: Pick<Clock, "now"> = defaultClock) {
  const active = new Set<Activity>();
  const recent: Activity[] = [];
  let droppedActive = 0;
  let evictedCompleted = 0;
  function begin(name: string, kind: Activity["kind"]): () => void {
    if (active.size >= MAX_ACTIVE) {
      droppedActive++;
      return () => {};
    }
    const activity: Activity = { name, kind, start: clock.now() };
    active.add(activity);
    return () => {
      if (!active.delete(activity)) return;
      activity.end = clock.now();
      if (activity.end - activity.start < MIN_COMPLETED_MS) return;
      recent.push(activity);
      if (recent.length > MAX_RECENT) { recent.shift(); evictedCompleted++; }
    };
  }
  function overlap(from: number, to: number) {
    const rows = [...active, ...recent]
      .filter(row => row.start < to && (row.end ?? to) > from)
      .map(row => ({
        name: row.name, kind: row.kind, activeAtSample: row.end === undefined,
        durationMs: round((row.end ?? to) - row.start),
        overlapMs: round(Math.min(row.end ?? to, to) - Math.max(row.start, from)),
      }))
      .sort((a, b) => b.overlapMs - a.overlapMs);
    return {
      operations: rows.slice(0, 12), overlappingCount: rows.length,
      omittedOverlaps: Math.max(0, rows.length - 12),
      activeTrackingDrops: droppedActive, completedTrackingEvictions: evictedCompleted,
      minCompletedDurationMs: MIN_COMPLETED_MS,
    };
  }
  function snapshotActive(now = clock.now()) {
    const rows = Array.from(active, row => ({
      name: row.name, kind: row.kind, ageMs: round(now - row.start),
    })).sort((a, b) => b.ageMs - a.ageMs);
    return { active: rows.slice(0, 12), activeCount: rows.length,
      omittedActive: Math.max(0, rows.length - 12), activeTrackingDrops: droppedActive };
  }
  return { begin, overlap, snapshotActive };
}

const activity = createRuntimeActivity();
export async function trackRuntimeTool<T>(knownToolName: string, fn: () => Promise<T>): Promise<T> {
  const finish = activity.begin(knownToolName, "tool");
  try { return await fn(); } finally { finish(); }
}
export function measureRuntimeSync<T>(name: "sqlite.trace-state" | "sqlite.trace-candidates", fn: () => T): T {
  const finish = activity.begin(name, "sync");
  try { return fn(); } finally { finish(); }
}

export function createRuntimeStallProbe(
  intervalMs: number, thresholdMs: number,
  options: {
    clock?: Clock;
    activity?: ReturnType<typeof createRuntimeActivity>;
    persistence?: () => { pending: number; completed: number; failed: number; dropped: number };
  } = {},
) {
  const clock = options.clock ?? defaultClock;
  const tracker = options.activity ?? activity;
  let lastTick = clock.now();
  let lastCpu = clock.processCpu();
  let lastThreadCpu = clock.threadCpu();
  let maxLagMs = 0;
  let stallCount = 0;
  let lastStallAt: string | null = null;
  let lastStallLagMs = 0;
  type Stall = {
    observedAt: string; lagMs: number; intervalElapsedMs: number;
    processCpuMs: number | null; mainThreadCpuMs: number | null;
    persistenceAtSample: ReturnType<NonNullable<typeof options.persistence>> | null;
    activity: ReturnType<typeof tracker.overlap>;
  };
  const recentStalls: Stall[] = [];
  function tick() {
    const now = clock.now();
    const cpu = clock.processCpu();
    const threadCpu = clock.threadCpu();
    const elapsed = Math.max(0, now - lastTick);
    const lag = Math.max(0, elapsed - intervalMs);
    maxLagMs = Math.max(maxLagMs, round(lag));
    if (lag >= thresholdMs) {
      stallCount++;
      lastStallAt = clock.wallNow();
      lastStallLagMs = round(lag);
      recentStalls.push({
        observedAt: lastStallAt, lagMs: lastStallLagMs, intervalElapsedMs: round(elapsed),
        processCpuMs: cpuDelta(lastCpu, cpu), mainThreadCpuMs: cpuDelta(lastThreadCpu, threadCpu),
        persistenceAtSample: options.persistence?.() ?? null,
        activity: tracker.overlap(lastTick, now),
      });
      if (recentStalls.length > MAX_STALLS) recentStalls.shift();
    }
    lastTick = now;
    lastCpu = cpu;
    lastThreadCpu = threadCpu;
  }
  function status() {
    return {
      probeIntervalMs: intervalMs, stallThresholdMs: thresholdMs,
      maxLagMs, stallCount, lastStallAt, lastStallLagMs,
      clock: "monotonic", attribution: "temporal-overlap-not-causation",
      recentStalls: recentStalls.slice(),
    };
  }
  function checkpoint() {
    return {
      sampledAt: clock.wallNow(),
      ...tracker.snapshotActive(clock.now()),
      stallCount, lastStallAt, lastStallLagMs,
      latestStall: recentStalls.at(-1) ?? null,
    };
  }
  return { tick, status, checkpoint };
}
