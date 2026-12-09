import fs from "node:fs";
import path from "node:path";
import {pathToFileURL} from "node:url";
const root=path.resolve(import.meta.dirname,"..");
const owner=path.resolve(process.env.MAURO_BLENDER_MCP_ROOT||path.join(root,"..","blender-mcp"));
const names=[
"blender_mesh_batch_diagnostic","blender_mesh_profile_loft_candidate","blender_mesh_wall_chord_audit","blender_mesh_group_travel_audit","blender_working_scene_gate","blender_mesh_adaptive_bevel_candidate","blender_mesh_multi_recess_candidate","blender_mesh_profile_section","blender_mesh_fit_candidate","blender_mesh_wall_delta_audit","blender_mesh_retriangulate_candidate","blender_mesh_candidate_search","blender_mesh_region_rebuild_candidate","blender_mesh_interface_fit_candidate","blender_mesh_surface_transition","blender_mesh_semantic_segmentation","blender_mesh_reference_alignment","blender_mesh_multiview_compare","blender_mesh_shading_audit","blender_mesh_uv_regional_unwrap","blender_material_batch_candidate"
];
const {toolMap}=await import(pathToFileURL(path.join(owner,"dist","src","tools","index.js")).href);
const schemas=names.map(name=>{
 const t=toolMap.get(name);if(!t)throw Error("Missing owner tool: "+name);
 const {handler,...schema}=t;
 // Read-only Bridge queries must not write files. Evidence remains inline.
 if(schema.annotations?.readOnlyHint){schema.inputSchema=structuredClone(schema.inputSchema);delete schema.inputSchema.properties.outputPath;}
 return schema;
});
const output="// Generated from explicit standalone allowlist; regenerate via scripts/generate-blender-geometry-proxy.mjs.\nimport type { BridgeToolSchema } from './types.js';\nexport const blenderGeometrySchemas: BridgeToolSchema[] = "+JSON.stringify(schemas,null,2)+";\n";
const target=path.join(root,"src","tools","blender-geometry-proxy-schemas.ts");
if(process.argv.includes("--check")){if(fs.readFileSync(target,"utf8")!==output)throw Error("Schema drift");}else fs.writeFileSync(target,output);
console.log("Blender geometry proxy schema parity: "+schemas.length);
