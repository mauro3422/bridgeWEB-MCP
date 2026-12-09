import fs from "node:fs";
import path from "node:path";
import {pathToFileURL} from "node:url";
const root=path.resolve(import.meta.dirname,"..");
const owner=path.resolve(process.env.MAURO_BLENDER_MCP_ROOT||path.join(root,"..","blender-mcp"));
const names=["blender_animation_package_audit","blender_skinning_deformation_audit","blender_rig_retarget_plan","blender_animation_retarget_candidate","blender_animation_runtime_audit","blender_animation_package_export"];
const {toolMap}=await import(pathToFileURL(path.join(owner,"dist","src","tools","index.js")).href);
const schemas=names.map(name=>{
 const t=toolMap.get(name);if(!t)throw Error("Missing owner tool "+name);
 const {handler,...schema}=t;
 if(name==="blender_rig_retarget_plan"){schema.annotations={...schema.annotations,readOnlyHint:false};}
 else if(schema.annotations?.readOnlyHint){schema.inputSchema=structuredClone(schema.inputSchema);delete schema.inputSchema.properties.outputPath;}
 return schema;
});
const output="// Generated from explicit standalone allowlist; regenerate via scripts/generate-blender-animation-proxy.mjs.\nimport type { BridgeToolSchema } from './types.js';\nexport const blenderAnimationSchemas: BridgeToolSchema[] = "+JSON.stringify(schemas,null,2)+";\n";
const target=path.join(root,"src","tools","blender-animation-proxy-schemas.ts");
if(process.argv.includes("--check")){if(fs.readFileSync(target,"utf8")!==output)throw Error("Schema drift");}else fs.writeFileSync(target,output);
console.log("Blender animation proxy schema parity: "+schemas.length);
