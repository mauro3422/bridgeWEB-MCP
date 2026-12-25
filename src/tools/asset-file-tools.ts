import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { lookup as dnsLookup } from "node:dns/promises";
import type { LookupAddress } from "node:dns";
import { BlockList, isIP, type LookupFunction } from "node:net";
import http from "node:http";
import https from "node:https";
import { z } from "zod";
import type { BridgeToolModule } from "./types.js";
import { resolveToolPath } from "./shared/path.js";
import { OWNER_ASSET_POLICY, OWNER_HEADER_BYTES, classifyOwnerAsset, checkOwnerDestination, fileIdentity,
  ownerAssetReadback, planOwnerAsset, removeIfSameStagedFile } from "./asset-intake-policy.js";

const MAX_FILE = 512 * 1024 * 1024;
const MAX_FILES = 8;
const MAX_TOTAL = 1024 * 1024 * 1024;
const CHUNK_TIMEOUT = 120000;
const hex = z.string().regex(/^[a-fA-F0-9]{64}$/);
const fileParam = z.object({
  download_url: z.string().url(),
  file_id: z.string().min(1).max(256),
  mime_type: z.string().max(200).optional(),
  file_name: z.string().max(512).optional(),
});
const targetParam = z.object({
  outputPath: z.string().min(1),
  expectedSha256: hex.optional(),
  expectedBytes: z.number().int().min(0).max(MAX_FILE).optional(),
});
const input = z.object({
  files: z.array(fileParam).min(1).max(MAX_FILES),
  targets: z.array(targetParam).min(1).max(MAX_FILES),
  manifestPath: z.string().optional(),
  overwrite: z.boolean().default(false),
  preflightOnly: z.boolean().default(false),
  intake: z.object({profile:z.literal(OWNER_ASSET_POLICY), ownerRoot:z.string().min(1)}).strict().optional(),
});

const blockedIpv4 = new BlockList();
for (const [subnet, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24],
  ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) blockedIpv4.addSubnet(subnet, prefix, "ipv4");

const globalIpv6 = new BlockList();
globalIpv6.addSubnet("2000::", 3, "ipv6");
const blockedIpv6 = new BlockList();
for (const [subnet, prefix] of [
  ["2001:2::", 48], ["2001:10::", 28], ["2001:db8::", 32], ["2001::", 23],
] as const) blockedIpv6.addSubnet(subnet, prefix, "ipv6");

function localIp(address: string): boolean {
  const type = isIP(address);
  if (type === 4) return blockedIpv4.check(address, "ipv4");
  if (type !== 6) return true;
  const normalized = address.toLowerCase();
  if (normalized.startsWith("::ffff:")) {
    const mapped = normalized.slice("::ffff:".length);
    return isIP(mapped) !== 4 || localIp(mapped);
  }
  return !globalIpv6.check(address, "ipv6") || blockedIpv6.check(address, "ipv6");
}
// Exact regional ChatGPT endpoints observed on the authorized asset import path.
const CHATGPT_REGIONAL_STORAGE_HOSTS = [
  "sdmntprcentralus.oaiusercontent.com",
  "sdmntpreastus3.oaiusercontent.com",
  "sdmntpritalynorth.oaiusercontent.com",
] as const;
const guardedRegionalStorageHosts: ReadonlySet<string> = new Set(CHATGPT_REGIONAL_STORAGE_HOSTS);

// Do not log or rewrite the capability URL. The first-party origin verifies its
// signature over TLS; this guard requires a bounded read capability and independently pinned bytes.
function assertRegionalStorageCapability(url: URL, target: z.infer<typeof targetParam>, now = Date.now()) {
  if (!guardedRegionalStorageHosts.has(url.hostname.replace(/\.$/, "").toLowerCase())) return;
  if (!guardedRegionalStorageHosts.has(url.hostname) || url.hash)
    throw new Error("[unsafe-url] The regional file endpoint requires its exact HTTPS host and no fragment");
  if (!target.expectedSha256 || target.expectedBytes === undefined || target.expectedBytes <= 0)
    throw new Error("[integrity-required] Regional file downloads require expected SHA-256 and byte count");
  const unique = (key: string) => {
    const values = url.searchParams.getAll(key);
    return values.length === 1 ? values[0] : undefined;
  };
  const signature = unique("sig");
  const expiryValue = unique("se");
  const expiry = expiryValue ? Date.parse(expiryValue) : NaN;
  const permission = unique("sp");
  if (!signature || !Number.isFinite(expiry) || permission !== "r")
    throw new Error("[unsafe-url] The regional endpoint requires a signed, read-only file capability");
  if (expiry <= now)
    throw new Error("[capability-expired] The authorized regional file link has expired; reselect the original file");
}

// Exact first-party endpoints observed in host-authorized ChatGPT file transfers.
// A nonempty deployment override still replaces, rather than expands, these defaults.
export function assetFileDownloadHosts(configured = process.env.BRIDGE_ASSET_FILE_HOSTS): string[] {
  return (configured || `files.oaiusercontent.com,sdmntprbrazilsouth.oaiusercontent.com,${CHATGPT_REGIONAL_STORAGE_HOSTS.join(",")}`)
    .split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
}

type CheckedUrl = { url: URL; addresses: LookupAddress[] };
async function checkUrl(raw: string, target: z.infer<typeof targetParam>): Promise<CheckedUrl> {
  const url = new URL(raw);
  const testLocal = process.env.NODE_ENV === "test" && process.env.BRIDGE_MCP_TEST_ASSET_LOCALHOST === "1";
  if (testLocal && url.protocol === "http:" && url.hostname === "asset-import-test.invalid")
    return { url, addresses: [{ address: "127.0.0.1", family: 4 }] };
  if (testLocal && url.protocol === "http:" && (url.hostname === "localhost" || url.hostname === "127.0.0.1"))
    return { url, addresses: [{ address: "127.0.0.1", family: 4 }] };
  if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443"))
    throw new Error("[unsafe-url] Only HTTPS standard-port file download URLs are allowed");
  const host = url.hostname.replace(/\.$/, "").toLowerCase();
  if (host === "localhost" || isIP(host)) throw new Error("[unsafe-url] IP literal / localhost refused");
  const names = assetFileDownloadHosts();
  if (!names.some(n => host === n || (n.startsWith("*.") && host.endsWith(n.slice(1)))))
    throw new Error(`[unsafe-url] Download hostname not allowlisted: ${host.slice(0, 253)}; verify provider origin before configuring BRIDGE_ASSET_FILE_HOSTS`);
  assertRegionalStorageCapability(url, target);
  const addresses = await dnsLookup(host, { all: true, verbatim: true });
  if (!addresses.length || addresses.some(x => localIp(x.address)))
    throw new Error("[unsafe-url] Private / invalid DNS answer");
  return { url, addresses };
}
function pinnedLookup(addresses: LookupAddress[]): LookupFunction {
  return (_hostname, options, callback) => {
    const family = options.family ?? 0;
    const candidates = addresses.filter(x => !family || x.family === family);
    if (!candidates.length) {
      const error = Object.assign(new Error("No validated address matches the requested family"), { code: "ENOTFOUND" });
      callback(error, "", 0);
      return;
    }
    if (options.all) callback(null, candidates);
    else callback(null, candidates[0]!.address, candidates[0]!.family);
  };
}
function requestPinned(url: URL, addresses: LookupAddress[], signal: AbortSignal) {
  return new Promise<http.IncomingMessage>((resolve, reject) => {
    const transport = url.protocol === "https:" ? https : http;
    const request = transport.request(url, {
      method: "GET",
      headers: { "accept-encoding": "identity" },
      signal,
      lookup: pinnedLookup(addresses),
    }, resolve);
    request.once("error", reject);
    request.end();
  });
}
function detectMime(h: Buffer): string {
  if (h.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return "image/png";
  const gifSignature = h.subarray(0,6).toString("ascii");
  if (gifSignature === "GIF87a" || gifSignature === "GIF89a") return "image/gif";
  if (h.length >= 3 && h[0] === 255 && h[1] === 216 && h[2] === 255) return "image/jpeg";
  if (h.subarray(0,4).toString("ascii") === "RIFF" && h.subarray(8,12).toString("ascii")==="WEBP") return "image/webp";
  if (h.subarray(0,4).toString("ascii") === "RIFF" && h.subarray(8,12).toString("ascii")==="WAVE") return "audio/wav";
  if (h.subarray(0,4).toString("ascii") === "fLaC") return "audio/flac";
  if (h.subarray(0,4).toString("ascii") === "OggS") return "application/ogg";
  if (h.subarray(0,3).toString("ascii") === "ID3") return "audio/mpeg";
  if (h.subarray(4,8).toString("ascii") === "ftyp") return "video/mp4";
  if (h.subarray(0,4).toString("hex") === "1a45dfa3") return "video/x-matroska";
  if (h.subarray(0,5).toString("ascii") === "%PDF-") return "application/pdf";
  if (h.subarray(0,4).toString("hex") === "504b0304") return "application/zip";
  if (h.subarray(0,6).toString("ascii") === "BLENDER") return "application/x-blender";
  return "application/octet-stream";
}
async function transferOne(file: z.infer<typeof fileParam>, target: z.infer<typeof targetParam>, byteBudget: number, checked: CheckedUrl,
  ownerPlan?: Awaited<ReturnType<typeof planOwnerAsset>>) {
  const outputPath = resolveToolPath(target.outputPath, { access:"write" });
  const temp = outputPath + ".incoming-" + crypto.randomUUID();
  const { url, addresses } = checked;
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), CHUNK_TIMEOUT);
  let response: http.IncomingMessage | undefined;
  try {
    response = await requestPinned(url, addresses, abort.signal);
    if (response.statusCode === undefined || response.statusCode < 200 || response.statusCode >= 300)
      throw new Error("[source-unavailable] Download rejected: " + (response.statusCode ?? "no-status"));
    const contentEncoding = response.headers["content-encoding"];
    if (contentEncoding && contentEncoding.toLowerCase() !== "identity")
      throw new Error("[source-unavailable] Encoded transfer responses are not accepted");
    const lengthHeader = response.headers["content-length"];
    if (lengthHeader && Number(Array.isArray(lengthHeader) ? lengthHeader[0] : lengthHeader) > byteBudget)
      throw new Error("[too-large] File exceeds its remaining import budget");
    await fs.mkdir(path.dirname(outputPath), { recursive:true });
    const stream = await fs.open(temp, "wx");
    const hash = crypto.createHash("sha256");
    const headerLimit = ownerPlan ? OWNER_HEADER_BYTES : 32;
    let bytes = 0; let header = Buffer.alloc(0);
    try {
      try {
        for await (const packet of response) {
          const chunk = Buffer.from(packet);
          bytes += chunk.length;
          if (bytes > byteBudget) throw new Error("[too-large] Stream exceeded its remaining import budget");
          if (header.length < headerLimit) header = Buffer.concat([header, chunk.subarray(0, headerLimit - header.length)]);
          hash.update(chunk);
          await stream.writeFile(chunk);
        }
      } catch (error) {
        response.destroy();
        throw error;
      }
    } finally { await stream.close(); }
    if (!bytes) throw new Error("[source-unavailable] Empty file");
    const sha256 = hash.digest("hex");
    if (target.expectedSha256 && target.expectedSha256.toLowerCase() !== sha256)
      throw new Error("[integrity-mismatch] SHA-256 differs from expected bytes");
    if (target.expectedBytes !== undefined && target.expectedBytes !== bytes)
      throw new Error("[integrity-mismatch] File length differs");
    const mime = detectMime(header);
    const artifact = ownerPlan ? classifyOwnerAsset(ownerPlan,header,mime,file.mime_type,file.file_name) : null;
    if (!artifact && file.mime_type && file.mime_type.toLowerCase() !== mime && mime !== "application/octet-stream" &&
        file.mime_type.toLowerCase() !== "application/octet-stream")
      throw new Error("[integrity-mismatch] Declared MIME differs from signature");
    return { outputPath, temp, bytes, sha256, mime, fileId: file.file_id, sourceName: file.file_name ?? null, ...(artifact && ownerPlan ? {artifact,ownerRelativePath:ownerPlan.relativePath} : {}) };
  } catch (error) { await fs.rm(temp, { force: true }).catch(()=>undefined); throw error; }
  finally { response?.destroy(); clearTimeout(timer); }
}
type Stage = Awaited<ReturnType<typeof transferOne>>;
async function importFiles(args: z.infer<typeof input>) {
  if (args.files.length !== args.targets.length) throw new Error("files/targets lengths must match");
  const declaredBytes = args.targets.reduce((total, item) => total + (item.expectedBytes ?? 0), 0);
  if (declaredBytes > MAX_TOTAL) throw new Error("Declared batch byte budget exceeded");
  const paths = args.targets.map(x => resolveToolPath(x.outputPath, { access: "write" }));
  if (new Set(paths.map(s=>s.toLowerCase())).size !== paths.length) throw new Error("Duplicate destination path");
  const manifest = args.manifestPath ? resolveToolPath(args.manifestPath, { access:"write" }) : null;
  if (manifest && (path.extname(manifest).toLowerCase()!==".json" || paths.includes(manifest)))
    throw new Error("Invalid manifest target");
  if (args.overwrite) throw new Error("Overwrite intentionally unsupported for newly imported file assets");
  // The caller's requested scope constrains but never authorizes a write.
  // Existing host project binding and path policy remain mandatory.
  if (args.intake && !path.isAbsolute(args.intake.ownerRoot)) throw new Error("[asset-policy] Absolute owner root required");
  const ownerRoot = args.intake ? resolveToolPath(args.intake.ownerRoot,{access:"write"}) : null;
  if (ownerRoot && !manifest) throw new Error("[asset-policy] Owner-verified profile requires a receipt path");
  const ownerPlans = ownerRoot ? await Promise.all(args.targets.map((target,i)=>planOwnerAsset(ownerRoot,{...target,outputPath:paths[i]!}))) : null;
  const ownerManifest = ownerRoot && manifest ? await checkOwnerDestination(ownerRoot,manifest) : null;
  if (ownerPlans) {
    const canon = ownerPlans.map(x=>x.target.toLowerCase());
    if (ownerManifest) canon.push(ownerManifest.canonical.toLowerCase());
    if (new Set(canon).size!==canon.length) throw new Error("[asset-policy] Repeated canonical destination");
  }
  const checkTargetNow=async (i:number)=>{
    const plan=ownerPlans?.[i];
    if (plan && ownerRoot) {
      const refreshed=await planOwnerAsset(ownerRoot,{...args.targets[i]!,outputPath:paths[i]!});
      if (refreshed.target!==plan.target) throw new Error("[asset-policy] Destination owner resolution changed");
    }
    return plan;
  };
  for (const p of [...paths, ...(manifest?[manifest]:[])]) {
    try { await fs.access(p); throw new Error("Existing destination: " + p); }
    catch(e) { if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e; }
  }
  // Validate the entire batch before contacting any download endpoint; pin DNS results.
  // A dry-run receipt never authorizes a later import: each actual call revalidates.
  const checked = await Promise.all(args.files.map((file, i) => checkUrl(file.download_url, args.targets[i]!)));
  if (args.preflightOnly) return {
    preflightOnly: true, policyPassed: true, downloadChecked: false, integrityVerified: false, count: checked.length,
    sources: checked.map(({url, addresses}, i) => ({hostname: url.hostname, resolvedAddressCount: addresses.length,
      expectedSha256: args.targets[i]!.expectedSha256 ?? null, expectedBytes: args.targets[i]!.expectedBytes ?? null})),
    ...(ownerPlans ? {artifactIntakeProfile:OWNER_ASSET_POLICY, declaredItems:ownerPlans.length} : {}),
    note: "URL/DNS/path policy only; no download or write. Import revalidates.",
  };
  const staged: Stage[] = [];
  const committed: string[] = [];
  const ids = new Map<string,Awaited<ReturnType<typeof fileIdentity>>>();
  const readbacks = new Map<string,Awaited<ReturnType<typeof ownerAssetReadback>>>();
  let manifestTemp: string|null = null;
  let remainingBytes = MAX_TOTAL;
  try {
    for (let i=0; i<args.files.length; i++) {
      const plan=await checkTargetNow(i);
      const x = await transferOne(args.files[i]!, args.targets[i]!, Math.min(MAX_FILE, remainingBytes), checked[i]!, plan);
      staged.push(x);
      remainingBytes -= x.bytes;
    }
    for (const [i,item] of staged.entries()) {
      const plan=await checkTargetNow(i);
      const id=plan ? await fileIdentity(item.temp) : null;
      // The existing no-clobber commit still owns the hard link.
      await fs.link(item.temp,item.outputPath);
      committed.push(item.outputPath);
      if (plan && id) {
        ids.set(item.outputPath,id);
        readbacks.set(item.outputPath,await ownerAssetReadback(item.outputPath,plan,id));
      }
      await fs.rm(item.temp,{force:true});
    }
    const saved=staged.map(({temp,...rest})=>({ ...rest,
      ...(readbacks.has(rest.outputPath)?{readback:readbacks.get(rest.outputPath)}:{})}));
    if (manifest) {
      await fs.mkdir(path.dirname(manifest), {recursive:true});
      if (ownerRoot && ownerPlans && ownerManifest) {
        const now=await checkOwnerDestination(ownerRoot,manifest);
        if (now.canonical!==ownerManifest.canonical) throw new Error("[asset-policy] Receipt owner resolution changed");
        const content=Buffer.from(JSON.stringify({schemaVersion:2,profile:OWNER_ASSET_POLICY,ownerRoot,
          createdAt:new Date().toISOString(),items:saved},null,2),"utf8");
        const expected={bytes:content.length,sha256:crypto.createHash("sha256").update(content).digest("hex")};
        manifestTemp=manifest+".incoming-"+crypto.randomUUID();
        await fs.writeFile(manifestTemp,content,{flag:"wx"});
        const id=await fileIdentity(manifestTemp);
        await fs.link(manifestTemp,manifest);
        committed.push(manifest);
        ids.set(manifest,id);
        await ownerAssetReadback(manifest,expected,id);
        await fs.rm(manifestTemp,{force:true});
        manifestTemp=null;
      } else {
        await fs.writeFile(manifest,JSON.stringify({schemaVersion:1,createdAt:new Date().toISOString(),items:saved},null,2),{encoding:"utf8",flag:"wx"});
        committed.push(manifest);
      }
    }
    return {count:staged.length,saved,manifestPath:manifest,verified:true,transport:"chatgpt-authorized-file-parameter",encodedPayloadInText:false,
      ...(ownerPlans?{artifactIntakeProfile:OWNER_ASSET_POLICY,committedReadbackVerified:true}:{})};
  } catch(err) {
    await Promise.all(staged.map(s=>fs.rm(s.temp,{force:true}).catch(()=>undefined)));
    if (manifestTemp) await fs.rm(manifestTemp,{force:true}).catch(()=>undefined);
    await Promise.all(committed.map(p=>{
      const id=ids.get(p);
      return (id?removeIfSameStagedFile(p,id):fs.rm(p,{force:true})).catch(()=>undefined);
    }));
    throw err;
  }
}
export const assetFileToolModule: BridgeToolModule = {
 name:"asset-files",
 tools:[{
  name:"asset_import_files",
  description:"Import ChatGPT-authorized files (images, audio, video, documents, archives, .blend, other bytes) to safe authorized local paths. Use ChatGPT file attachments/generations as top-level file parameters; the host resolves file_id/download_url automatically. No manual Base64, execution, installation or decompression. HTTPS allowlisted download, streamed atomic staging, SHA-256 and receipt. Maximum 512 MiB per file / 1 GiB batch; no execution or installation. preflightOnly checks batch URL/DNS/path policy without downloads or writes; does not verify source availability or bytes.",
  inputSchema:{
   type:"object",properties:{
    files:{type:"array",minItems:1,maxItems:MAX_FILES,items:{type:"object",properties:{download_url:{type:"string"},file_id:{type:"string"},mime_type:{type:"string"},file_name:{type:"string"}},required:["download_url","file_id"],additionalProperties:false}},
    targets:{type:"array",minItems:1,maxItems:MAX_FILES,items:{type:"object",properties:{outputPath:{type:"string"},expectedSha256:{type:"string",pattern:"^[a-fA-F0-9]{64}$"},expectedBytes:{type:"number",minimum:0,maximum:MAX_FILE}},required:["outputPath"],additionalProperties:false}},
    manifestPath:{type:"string"},overwrite:{type:"boolean",default:false},preflightOnly:{type:"boolean",default:false},
    intake:{type:"object",properties:{profile:{type:"string",enum:[OWNER_ASSET_POLICY]},ownerRoot:{type:"string",minLength:1}},
      required:["profile","ownerRoot"],additionalProperties:false,
      description:"Opt-in exact byte/SHA contract in an owner folder. Requires manifestPath. 3MF/G-code are QA only; copying never installs, executes, or approves printing."}
   },required:["files","targets"],additionalProperties:false
  }, _meta:{"openai/fileParams":["files"]},annotations:{readOnlyHint:false,destructiveHint:true,openWorldHint:true}
 }],
 handlers:{asset_import_files:async raw=>importFiles(input.parse(raw))}
};
