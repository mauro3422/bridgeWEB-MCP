import path from "node:path";
import { configuredProviderPath } from "../tool-portability.js";
import {pathToFileURL} from "node:url";
import type {BridgeToolModule} from "./types.js";
import {resolveToolPath} from "./shared/process.js";
import {blenderGeometrySchemas} from "./blender-geometry-proxy-schemas.js";

const root=()=>configuredProviderPath("BRIDGE_BLENDER_MCP_ROOT", "D:/Dev/blender-mcp", "MAURO_BLENDER_MCP_ROOT");
const reads=["expectedBlendFile","baselineBlendFile","acceptedBlendFile","candidateBlendFile"];
const writes=["outputBlendFile"];
function checkedPath(v:unknown, access:"read"|"write"):string {
 if(typeof v!=="string"||!path.isAbsolute(v)||path.extname(v).toLowerCase()!==".blend")throw Error("Absolute .blend path required");
 return resolveToolPath(v,{access});
}
export const blenderGeometryProxyToolModule:BridgeToolModule={
 name:"blender-geometry-standalone-proxy",
 // A loft publishes a new SHA-pinned candidate .blend; the owner's
 // non-destructive annotation describes source preservation, not absence of writes.
 tools:blenderGeometrySchemas.map(schema=>schema.name==="blender_mesh_profile_loft_candidate"
  ? {...schema,metadata:{role:"provider-proxy",family:"blender-geometry-standalone-proxy",lifecycle:"stable",mssrLifecycle:{effect:"mutate",scale:"substantial"}}}
  : schema),
 handlers:Object.fromEntries(blenderGeometrySchemas.map(schema=>[schema.name,async(raw:Record<string,unknown>)=>{
  const properties=schema.inputSchema.properties as Record<string,unknown>;
  for(const key of Object.keys(raw))if(!Object.hasOwn(properties,key))throw Error("Unknown or prohibited argument: "+key);
  const args={...raw};
  for(const key of reads)if(Object.hasOwn(args,key))args[key]=checkedPath(args[key],"read");
  if(Object.hasOwn(args,"referenceImageFile")){
   const ref=args.referenceImageFile;
   if(typeof ref!=="string"||!path.isAbsolute(ref)||![".png",".jpg",".jpeg"].includes(path.extname(ref).toLowerCase()))throw Error("Absolute PNG/JPEG reference path required");
   args.referenceImageFile=resolveToolPath(ref,{access:"read"});
  }
  for(const key of writes)if(Object.hasOwn(args,key)){
   args[key]=checkedPath(args[key],"write");
   if(reads.some(k=>typeof args[k]==="string"&&path.resolve(String(args[k])).toLowerCase()===path.resolve(String(args[key])).toLowerCase()))throw Error("Candidate output must differ from every source");
  }
  if(Object.hasOwn(args,"outputDirectory")){
   if(typeof args.outputDirectory!=="string"||!path.isAbsolute(args.outputDirectory))throw Error("Absolute output directory required");
   args.outputDirectory=resolveToolPath(args.outputDirectory,{access:"write"});
  }
  const {toolMap}=await import(pathToFileURL(path.join(root(),"dist","src","tools","index.js")).href);
  const tool=toolMap.get(schema.name);
  if(!tool||typeof tool.handler!=="function")throw Error("Missing standalone tool "+schema.name);
  const upstream=structuredClone(tool.inputSchema);
  if(tool.annotations?.readOnlyHint)delete upstream.properties.outputPath;
  if(JSON.stringify(upstream)!==JSON.stringify(schema.inputSchema)||JSON.stringify(tool.annotations)!==JSON.stringify(schema.annotations))throw Error("Standalone schema drift; regenerate and verify Bridge proxy");
  return await tool.handler(args);
 }]))
};
