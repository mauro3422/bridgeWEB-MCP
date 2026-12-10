import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import {z} from "zod";
import {getBridgeToolProfile} from "../tool-portability.js";
import {resolveToolPath} from "../tools/shared/path.js";
import {GCODE_WORKSPACE_URI,GCODE_WORKSPACE_HTML} from "./viewer.js";
import {GCODE_WORKSPACE_URI as V1_URI,GCODE_WORKSPACE_HTML as V1_HTML} from "./viewer-v1.js";
import {GCODE_WORKSPACE_URI as V2_URI,GCODE_WORKSPACE_HTML as V2_HTML} from "./viewer-v2.js";

export const GCODE_WORKSPACE_OPEN="gcode_workspace_open";
const id=z.string().regex(/^[a-f0-9]{64}$/);
const segment=z.tuple([z.number().finite(),z.number().finite(),z.number().finite(),z.number().finite(),z.number().int().nonnegative(),z.number().finite().positive(),z.number().int().nullable(),z.string().min(1).max(100),z.number().finite().nullable()]);
const visual=z.object({filamentColors:z.array(z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable()).max(16),roles:z.array(z.enum(["tower","flush","other"])).max(50000),sourceLines:z.array(z.number().int().positive()).max(50000),platePolygonMm:z.array(z.tuple([z.number().finite().min(-2000).max(2000),z.number().finite().min(-2000).max(2000)])).min(3).max(32).nullable(),buildHeightMm:z.number().finite().positive().max(2000).nullable(),printerModel:z.string().max(100).nullable(),wholeFilePurge:z.object({towerFilamentMm:z.number().finite().nonnegative(),changePurgeFilamentMm:z.number().finite().nonnegative(),initialToolSource:z.string().max(100)}).strict().nullable()}).strict();
const schema=z.object({schema:z.literal("gcode-workspace-v1"),name:z.string().min(1).max(300),sourceSha256:id,plate:z.number().int().min(1).max(50),heights:z.array(z.number().finite()).min(1).max(4000),segments:z.array(segment).min(1).max(50000),scope:z.object({minZ:z.number().finite().nullable(),maxZ:z.number().finite().nullable()}).strict(),visual:visual.optional(),semantics:z.literal("extrusion centerlines; parsed extrusion Z; no travel or line-index guarantee")}).strict();
const maxBytes=4*1024*1024;
// The Bambu provider owns this immutable QA store. No caller-supplied path.
const root=()=>getBridgeToolProfile()==="portable"
 ? resolveToolPath(process.env.BRIDGE_GCODE_SNAPSHOT_ROOT||path.join(process.cwd(),"data","gcode-snapshots"),{access:"read"})
 : path.resolve(process.env.BRIDGE_GCODE_SNAPSHOT_ROOT||"D:/Dev/bambu-studio-mcp/qa/gcode-workspace/snapshots");
export async function openGcodeSnapshot(snapshotId:string){
 const sha=id.parse(snapshotId),dir=root(),file=path.join(dir,sha+".json");
 // No arbitrary path; reject symlinks and directory indirection, check raw content SHA.
 const realDir=await fs.realpath(dir),realFile=await fs.realpath(file);
 if(path.relative(dir,realDir)!==""||path.relative(realDir,realFile)!==sha+".json"||(await fs.lstat(file)).isSymbolicLink())throw Error("Snapshot path not canonical");
 const h=await fs.open(file,"r");
 try{const s=await h.stat();if(!s.isFile()||s.size>maxBytes||s.size===0)throw Error("Snapshot exceeds budget");
 const b=Buffer.alloc(s.size+1),n=await h.read(b,0,b.length,0);if(n.bytesRead!==s.size)throw Error("Snapshot changed during read");
 const raw=b.subarray(0,n.bytesRead);if(crypto.createHash("sha256").update(raw).digest("hex")!==sha)throw Error("Snapshot SHA mismatch");
 const p=schema.parse(JSON.parse(raw.toString("utf8")));
 if(p.heights.some((z,i)=>i>0&&z<=p.heights[i-1])||p.segments.some(s=>s[4]>=p.heights.length))throw Error("Invalid layer index/order");
 if(p.visual&&(p.visual.roles.length!==p.segments.length||p.visual.sourceLines.length!==p.segments.length))throw Error("Invalid visual metadata alignment");
 return {...p,snapshotId:sha,writes:false as const};
 }finally{await h.close()}
}
export const gcodeLegacyResource={uri:V1_URI,name:"G-Code Workspace G01",description:"Read-only extrusion trajectory viewer from a SHA-pinned Bambu parser snapshot",html:V1_HTML} as const;
export const gcodeV2Resource={uri:V2_URI,name:"G-Code Workspace G01-D",description:"Read-only extrusion trajectory viewer with compact SVG controls",html:V2_HTML,displayModes:["inline","fullscreen"]} as const;
export const gcodeCandidateResource={uri:GCODE_WORKSPACE_URI,name:"G-Code Workspace G01-E",description:"Read-only extrusion viewer with source filament colors, outlines and purge evidence",html:GCODE_WORKSPACE_HTML,displayModes:["inline","fullscreen"]} as const;
export const gcodeCandidateDescriptor={name:GCODE_WORKSPACE_OPEN,description:"Open a SHA-pinned prepared G-code snapshot in the candidate viewer. No printer, file or slicer mutation.",inputSchema:{type:"object",properties:{snapshotId:{type:"string",pattern:"^[a-f0-9]{64}$"}},required:["snapshotId"],additionalProperties:false},annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false},_meta:{ui:{resourceUri:GCODE_WORKSPACE_URI,visibility:["model"]}}} as const;
