import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { DEFAULT_MAX_FILE_BYTES, SERVER_NAME, SERVER_VERSION } from "../config.js";
import type { BridgeToolModule } from "./types.js";
import { resolveToolPath } from "./shared/process.js";

async function readTextFile(filePath: string, maxBytes: number) {
  const resolved = resolveToolPath(filePath);
  const stat = await fs.stat(resolved);
  if (!stat.isFile()) throw new Error("Path is not a file.");
  if (stat.size > maxBytes) throw new Error(`File too large: ${stat.size} bytes > ${maxBytes} bytes.`);
  const text = await fs.readFile(resolved, "utf8");
  return { path: resolved, bytes: stat.size, text };
}

const DIRECTORY_SCAN_LIMIT = 5_000;
const PER_DIRECTORY_SCAN_LIMIT = 200;
const DEFAULT_DIRECTORY_DETAILS = 200;
const MAX_DIRECTORY_DETAILS = 1_000;

async function listDir(dirPath: string, depth: number, maxEntries: number) {
  const root = resolveToolPath(dirPath);
  const entries: Array<{ type: string; path: string; size?: number }> = [];
  const summary = { scannedEntries: 0, directories: 0, files: 0, other: 0, fileBytes: 0 };
  const scanLimits = new Set<"per-directory" | "global">();
  let directoriesRead = 0;
  async function walk(current: string, level: number) {
    const dir = await fs.opendir(current);
    directoriesRead++;
    let scannedHere = 0;
    for await (const entry of dir) {
      if (summary.scannedEntries >= DIRECTORY_SCAN_LIMIT) {
        scanLimits.add("global");
        return;
      }
      if (scannedHere >= PER_DIRECTORY_SCAN_LIMIT) {
        scanLimits.add("per-directory");
        break;
      }
      scannedHere++;
      const full = path.join(current, entry.name);
      const rel = path.relative(root, full) || ".";
      // Do not follow symbolic links for file-size accounting.
      const stat = await fs.lstat(full);
      const type = stat.isDirectory() && entry.isDirectory() ? "dir" :
        stat.isFile() && entry.isFile() ? "file" : "other";
      summary.scannedEntries++;
      if (type === "dir") summary.directories++;
      else if (type === "file") {
        if (!Number.isSafeInteger(stat.size) || stat.size < 0 ||
            !Number.isSafeInteger(summary.fileBytes + stat.size)) {
          throw new Error("Directory file-size total exceeds exact safe-integer range.");
        }
        summary.files++;
        summary.fileBytes += stat.size;
      } else summary.other++;
      if (entries.length < maxEntries) {
        entries.push(type === "file" ? { type, path: rel, size: stat.size } : { type, path: rel });
      }
      if (type === "dir" && level < depth) await walk(full, level + 1);
      if (scanLimits.has("global")) return;
    }
  }
  await walk(root, 1);
  return {
    root, depth, entries, summary,
    scan: { complete: scanLimits.size === 0, limitsReached: [...scanLimits],
      maxScannedEntries: DIRECTORY_SCAN_LIMIT, perDirectoryLimit: PER_DIRECTORY_SCAN_LIMIT,
      directoriesRead, scope: "requested-depth", snapshotAtomic: false },
    delivery: { maxEntries, returnedEntries: entries.length,
      omittedScannedEntries: summary.scannedEntries - entries.length,
      truncated: entries.length < summary.scannedEntries },
  };
}

export const coreToolModule: BridgeToolModule = {
  name: "core",
  tools: [
    { name: "system_info", description: "Return basic OS, Node, CPU, memory, hostname and cwd information.", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
    { name: "list_dir", description: "List a directory within bounded depth and scan limits; report counts and logical file bytes for visited entries. maxEntries 0 returns summary only; scan.complete distinguishes incomplete traversal from omitted details.", inputSchema: { type: "object", properties: { path: { type: "string" }, depth: { type: "integer", default: 1, minimum: 1, maximum: 5 }, maxEntries: { type: "integer", default: DEFAULT_DIRECTORY_DETAILS, minimum: 0, maximum: MAX_DIRECTORY_DETAILS } }, required: ["path"], additionalProperties: false } },
    { name: "read_text_file", description: "Read a UTF-8 text file with a maximum byte limit.", inputSchema: { type: "object", properties: { path: { type: "string" }, maxBytes: { type: "number", default: DEFAULT_MAX_FILE_BYTES } }, required: ["path"], additionalProperties: false } },
  ],
  handlers: {
    system_info: () => ({
      server: { name: SERVER_NAME, version: SERVER_VERSION },
      hostname: os.hostname(),
      platform: os.platform(),
      release: os.release(),
      arch: os.arch(),
      cpus: os.cpus().map((cpu) => cpu.model),
      totalMemory: os.totalmem(),
      freeMemory: os.freemem(),
      homedir: os.homedir(),
      cwd: process.cwd(),
      node: process.version,
    }),
    list_dir: async (args) => {
      const parsed = z.object({ path: z.string(), depth: z.number().int().min(1).max(5).default(1), maxEntries: z.number().int().min(0).max(MAX_DIRECTORY_DETAILS).default(DEFAULT_DIRECTORY_DETAILS) }).parse(args);
      return await listDir(parsed.path, parsed.depth, parsed.maxEntries);
    },
    read_text_file: async (args) => {
      const parsed = z.object({ path: z.string(), maxBytes: z.number().positive().default(DEFAULT_MAX_FILE_BYTES) }).parse(args);
      return await readTextFile(parsed.path, parsed.maxBytes);
    },
  },
};
