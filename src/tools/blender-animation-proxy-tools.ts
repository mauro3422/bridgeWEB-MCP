import fs from "node:fs/promises";
import crypto from "node:crypto";
import path from "node:path";
import { configuredProviderPath } from "../tool-portability.js";
import {pathToFileURL} from "node:url";
import type {BridgeToolModule} from "./types.js";
import {resolveToolPath} from "./shared/process.js";
import {blenderAnimationSchemas} from "./blender-animation-proxy-schemas.js";

const root=()=>configuredProviderPath("BRIDGE_BLENDER_MCP_ROOT", "D:/Dev/blender-mcp", "MAURO_BLENDER_MCP_ROOT");
const reads:Record<string,string>={glbPath:".glb",contractPath:".json",expectedBlendFile:".blend",sourceBlendFile:".blend",targetBlendFile:".blend",planPath:".json"};
function checked(v:unknown,access:"read"|"write",ext?:string){
 if(typeof v!=="string"||!path.isAbsolute(v)||(ext&&path.extname(v).toLowerCase()!==ext))throw Error("Absolute "+(ext??"directory")+" path required");
 return resolveToolPath(v,{access});
}
async function validatePlan(p:string,expected:unknown){
 const stat=await fs.stat(p);if(!stat.isFile()||stat.size>8*1024*1024)throw Error("Plan file budget exceeded");
 const b=await fs.readFile(p);if(b.length>8*1024*1024||typeof expected!=="string"||crypto.createHash("sha256").update(b).digest("hex")!==expected)throw Error("Plan SHA mismatch");
 const j=JSON.parse(b.toString("utf8"));
 for(const key of ["sourceBlendFile","targetBlendFile"])checked(j[key],"read",".blend");
}
export const blenderAnimationProxyToolModule:BridgeToolModule={
 name:"blender-animation-standalone-proxy",
 tools:blenderAnimationSchemas,
 handlers:Object.fromEntries(blenderAnimationSchemas.map(schema=>[schema.name,async(raw:Record<string,unknown>)=>{
  const props=schema.inputSchema.properties as Record<string,unknown>;
  for(const key of Object.keys(raw))if(!Object.hasOwn(props,key))throw Error("Unknown or prohibited argument: "+key);
  const args={...raw};
  for(const [key,ext] of Object.entries(reads))if(Object.hasOwn(args,key))args[key]=checked(args[key],"read",ext);
  if(Object.hasOwn(args,"outputPath"))args.outputPath=checked(args.outputPath,"write",".json");
  if(Object.hasOwn(args,"outputBlendFile"))args.outputBlendFile=checked(args.outputBlendFile,"write",".blend");
  if(Object.hasOwn(args,"outputDirectory"))args.outputDirectory=checked(args.outputDirectory,"write");
  if(schema.name==="blender_animation_retarget_candidate")await validatePlan(String(args.planPath),args.planSha256);
  const {toolMap}=await import(pathToFileURL(path.join(root(),"dist","src","tools","index.js")).href);
  const tool=toolMap.get(schema.name);
  if(!tool||typeof tool.handler!=="function")throw Error("Missing standalone tool "+schema.name);
  const upstream=structuredClone(tool.inputSchema);
  const annotations={...tool.annotations};
  if(schema.name==="blender_rig_retarget_plan")annotations.readOnlyHint=false;
  else if(tool.annotations?.readOnlyHint)delete upstream.properties.outputPath;
  if(JSON.stringify(upstream)!==JSON.stringify(schema.inputSchema)||JSON.stringify(annotations)!==JSON.stringify(schema.annotations))throw Error("Standalone schema drift; regenerate and verify Bridge proxy");
  return await tool.handler(args);
 }]))
};
