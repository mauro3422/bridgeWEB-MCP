import fs from "node:fs/promises";
import path from "node:path";
import {createReadStream} from "node:fs";
import {createHash} from "node:crypto";

// Additive contract for the existing asset_import_files handler; no transport,
// credentials, preview rendering, archive parsing, or production action here.
export const OWNER_ASSET_POLICY = "owner-verified-v1";
export const OWNER_HEADER_BYTES = 512;
const GENERIC = "application/octet-stream";
const SHA256 = /^[0-9a-f]{64}$/i;
const PRINT_DEST = new Set(["qa","staging",".bridge-evidence"]);
const CONTROL_DIRS = new Set([".git",".godot",".ssh",".mssr","node_modules",".codex"]);
const PRINT_MIME = ["model/3mf", "application/vnd.ms-package.3dmanufacturing-3dmodel+xml", "application/zip"];
const TYPED = {
 ".png": ["image/png",".png"], ".jpg":["image/jpeg",".jpeg"], ".jpeg":["image/jpeg",".jpeg"],
 ".webp":["image/webp",".webp"], ".gif":["image/gif",".gif"],
 ".pdf":["application/pdf",".pdf"], ".blend":["application/x-blender",".blend"],
 ".wav":["audio/wav",".wav"], ".flac":["audio/flac",".flac"], ".mp3":["audio/mpeg",".mp3"],
 ".zip":["application/zip",".zip"],
} satisfies Record<string, [string,string]>;
const GROUP = {
 mp4: [".mp4",".mov",".m4v"],
 ebml: [".webm",".mkv"],
 mfg: [".3mf",".gcode.3mf"],
 gcode: [".gcode",".gco"],
};
type Target = {outputPath: string; expectedSha256?: string; expectedBytes?: number};
type CheckedOwnerAsset = {
 target: string; relativePath: string; suffix: string; bytes: number; sha256:string;
};
type Artifact = {
 extension: string; kind: string; evidence: string; declaredMime: string|null;
 signatureMime: string|null; phase: "qa-no-print"|"owner-artifact-unvalidated"; nextValidation: string;
};
type Id = {dev: bigint; ino: bigint};
function mismatch(reason: string): never { throw new Error("[asset-policy] " + reason); }
function within(root: string, dest: string) {
 const rel = path.relative(root,dest);
 return rel !== "" && rel !== ".." && !rel.startsWith(".."+path.sep) && !path.isAbsolute(rel);
}
function suffix(name: string): string {
 const lower = name.toLowerCase();
 return lower.endsWith(".gcode.3mf") ? ".gcode.3mf" : path.extname(lower);
}
function formatKey(ext: string): string {
 const typed = (TYPED as Record<string,[string,string]>)[ext];
 if (typed) return typed[1];
 if (ext === ".gltf") return "gltf-text";
 if (ext === ".glb" || ext === ".stl" || ext === ".json" || ext === ".md" || ext === ".txt") return ext;
 for (const [family, values] of Object.entries(GROUP)) if (values.includes(ext)) return ext === ".gcode.3mf" ? "sliced-name" : family;
 return mismatch("Unsupported destination suffix in owner-verified profile");
}
async function nearestRealPath(p: string): Promise<string> {
 const suffixes = [];
 let current = p;
 for (;;) {
  try { return path.join(await fs.realpath(current), ...suffixes); }
  catch (error) {
   if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
   const parent = path.dirname(current);
   if (parent === current) throw error;
   suffixes.unshift(path.basename(current));
   current = parent;
  }
 }
}
function assetRelativeOK(parts: string[]) {
 if(parts.some(p=>CONTROL_DIRS.has(p.toLowerCase()))) mismatch("Control/cache directories are not owner asset destinations");
 if(parts.some(p=>p.includes(":")||/[ .]$/.test(p))) mismatch("Ambiguous asset path component");
}
export async function checkOwnerDestination(ownerRoot: string, outputPath: string, needsPrintQa=false): Promise<{canonical:string; relative:string}> {
 if(!path.isAbsolute(ownerRoot) || !path.isAbsolute(outputPath)) mismatch("Owner and destination must be absolute");
 const owner=path.resolve(ownerRoot), output=path.resolve(outputPath);
 if(!within(owner,output)) mismatch("Destination is outside requested owner root");
 const ownerReal=await fs.realpath(owner);
 if(!(await fs.stat(ownerReal)).isDirectory()) mismatch("Owner root must be a directory");
 const canonical=await nearestRealPath(output);
 if(!within(ownerReal,canonical)) mismatch("Canonical target is outside requested owner root");
 const relative=path.relative(owner,output);
 const canonicalRelative=path.relative(ownerReal,canonical);
 const parts=relative.split(path.sep), realParts=canonicalRelative.split(path.sep);
 assetRelativeOK(parts);
 assetRelativeOK(realParts);
 const inQa=(nameParts: string[])=>nameParts.slice(0,-1).some(p=>PRINT_DEST.has(p.toLowerCase()));
 if(needsPrintQa && !(inQa(parts)&&inQa(realParts))) mismatch("3MF/G-code may only land in an owner's explicit qa/staging folder");
 return {canonical,relative};
}
export async function planOwnerAsset(ownerRoot: string, target: Target): Promise<CheckedOwnerAsset> {
 if(typeof target.expectedSha256 !== "string" || !SHA256.test(target.expectedSha256) ||
    !Number.isSafeInteger(target.expectedBytes) || (target.expectedBytes ?? 0) <= 0)
  mismatch("Owner-verified assets require exact expected SHA-256 and nonzero byte count");
 const ext=suffix(target.outputPath);
 const key=formatKey(ext);
 const checked=await checkOwnerDestination(ownerRoot,target.outputPath,["sliced-name","mfg","gcode"].includes(key));
 return {target:checked.canonical,relativePath:checked.relative,suffix:ext,bytes:target.expectedBytes!,sha256:target.expectedSha256.toLowerCase()};
}
function asText(h: Buffer) {
 try {const s=new TextDecoder("utf-8",{fatal:true}).decode(h,{stream:true});
  return s.trim().length && !/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(s) ? s : null;
 } catch { return null; }
}
export function classifyOwnerAsset(p: {suffix: string; bytes:number}, h: Buffer, detected: string, sourceMime?: string, sourceName?: string): Artifact {
 const ext=p.suffix,key=formatKey(ext);
 if(sourceName && suffix(sourceName) && formatKey(suffix(sourceName))!==key) mismatch("Source and target suffix families disagree");
 let kind="opaque", evidence="bounded-signature", nextValidation="owner-application-review", signatureMime: string|null=detected===GENERIC?null:detected;
 let mimes: string[]=[];
 const must=(ok:boolean)=>{if(!ok) mismatch("Source bytes do not match the declared artifact class");};
 const known=(TYPED as Record<string,[string,string]>)[ext];
 if(known){
  must(detected===known[0]);
  mimes=[known[0]];
  if(ext===".wav") mimes.push("audio/x-wav","audio/wave");
  kind=known[0].startsWith("image/")?"image":known[0].startsWith("audio/")?"audio":ext===".zip"?"archive":ext===".blend"?"blend":"document";
  if(kind==="image" || kind==="audio") nextValidation="native-preview-if-supported-preserve-original";
  if(kind==="archive") nextValidation="bounded-archive-inspection-with-separate-authorization";
 } else if(key==="mfg"||key==="sliced-name") {
  must(detected==="application/zip");
  mimes=PRINT_MIME;kind="3mf-package-candidate";nextValidation="Bambu-MCP-preflight-do-not-print";
  evidence="zip-container-signature-only";
 } else if(key==="gcode"){
  must(Boolean(asText(h)));
  mimes=["text/plain","text/x-gcode","application/x-gcode"];kind="gcode-candidate";nextValidation="Bambu-MCP-preflight-do-not-print";
  evidence="text-prefix-only";signatureMime=null;
 } else if(key===".glb"){
  must(h.length>=20 && h.toString("ascii",0,4)==="glTF" &&
      h.readUInt32LE(4)===2 && h.readUInt32LE(8)===p.bytes &&
      h.readUInt32LE(12)>0 && h.readUInt32LE(12)+20<=p.bytes && h.toString("ascii",16,20)==="JSON");
  mimes=["model/gltf-binary"];signatureMime="model/gltf-binary";kind="glb-candidate";evidence="bounded-glb-header-and-length";
 } else if(key===".stl"){
  const isBinaryShape=h.length>=84 && h.readUInt32LE(80)>0 && 84+50*h.readUInt32LE(80)===p.bytes;
  const ascii=asText(h);
  must(isBinaryShape || Boolean(ascii && /^\s*solid(?:\s|$)/i.test(ascii) && /\bfacet\s+normal\b/i.test(ascii)));
  mimes=["model/stl","application/sla","application/vnd.ms-pki.stl","text/plain"];
  signatureMime=null;kind="stl-candidate";evidence=isBinaryShape?"stl-count-and-length-only":"ascii-stl-prefix-only";
 } else if(key==="mp4"||key==="ebml"){
  must(detected===(key==="mp4"?"video/mp4":"video/x-matroska"));
  mimes=key==="mp4"?["video/mp4","video/quicktime","application/mp4"]:["video/webm","video/x-matroska"];
  kind="video-container-candidate";evidence="container-signature-not-codec";
  nextValidation="native-preview-if-supported-preserve-original";
 } else {
  const s=asText(h);must(Boolean(s));
  if(key===".json"||key==="gltf-text") must(Boolean(s && /^\s*\{/.test(s)));
  kind=key==="gltf-text"?"gltf-text-candidate":"text-attachment"; signatureMime=null;
  mimes=key==="gltf-text"?["model/gltf+json","application/json","text/plain"]:
    key===".json"?["application/json","text/plain"]:["text/plain","text/markdown"];
  evidence="bounded-utf8-prefix-not-full-parse";
 }
 const declared=sourceMime?.toLowerCase().split(";",1)[0]?.trim() || null;
 if(declared && declared!==GENERIC && !mimes.includes(declared)) mismatch("Declared MIME and bounded format evidence disagree");
 return {extension:ext,kind,evidence,declaredMime:declared,signatureMime,
  phase:["mfg","sliced-name","gcode"].includes(key)?"qa-no-print":"owner-artifact-unvalidated", nextValidation};
}
export async function fileIdentity(p: string): Promise<Id> {
 const s=await fs.lstat(p,{bigint:true});
 if(!s.isFile() || s.ino===0n) mismatch("A regular verifiable staged file is required");
 return {dev:s.dev,ino:s.ino};
}
export async function ownerAssetReadback(file: string, expected: Pick<CheckedOwnerAsset,"sha256"|"bytes">, id: Id) {
 const check = async ()=>{
  const current=await fileIdentity(file);
  if(current.ino!==id.ino || current.dev!==id.dev) mismatch("Destination changed before readback");
 };
 await check();
 const hash=createHash("sha256");
 let bytes=0;
 for await (const chunk of createReadStream(file)){
  bytes+=chunk.length;
  if(bytes>expected.bytes) mismatch("Committed file readback exceeded pinned size");
  hash.update(chunk);
 }
 await check();
 const sha256=hash.digest("hex");
 if(bytes!==expected.bytes || sha256!==expected.sha256) mismatch("Committed file readback differs from pinned payload");
 return {verified:true as const,sha256,bytes};
}
// Keep a replacement from another writer untouched. Existing Bridge transaction
// still owns the actual link/rollback and path authorization; this is its identity guard.
export async function removeIfSameStagedFile(file: string, id: Id) {
 try {
  const current=await fileIdentity(file);
  if(current.ino===id.ino && current.dev===id.dev) await fs.unlink(file);
 } catch(error){if((error as NodeJS.ErrnoException).code!=="ENOENT") throw error;}
}
