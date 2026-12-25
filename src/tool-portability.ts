/** Explicit per-tool portability contract. New tools require a reviewed entry.
 * This is an availability profile, NOT a sandbox or permission boundary.
 */
import path from "node:path";
import { isIP } from "node:net";
export type BridgeToolProfile = "full" | "portable";
export type ToolPortability = { group: string; portable: boolean; dependency: string };
export function getBridgeToolProfile(env: NodeJS.ProcessEnv = process.env): BridgeToolProfile {
  const value = env.BRIDGE_MCP_TOOL_PROFILE?.trim() || "full";
  if (value !== "full" && value !== "portable") throw new Error("BRIDGE_MCP_TOOL_PROFILE must be full or portable");
  return value;
}
const groups: ReadonlyArray<readonly [string, boolean, string, string]> = [
  ["sala-local",false,"Explicitly configured local Python Sala coordination","sala_consultar sala_registrar mcp_local_consultar mcp_local_gestionar"],
  ["bridge-local",true,"Bridge-owned local operations; authorized paths and host prerequisites still apply","system_info list_dir read_text_file list_files_smart read_file_lines read_many_files search_files storage_growth_scan write_text_file apply_patch edit_lines binary_file_info binary_file_attach binary_file_read_chunk binary_file_write binary_upload_begin binary_upload_append binary_upload_status binary_upload_finish binary_upload_abort image_file_attach image_chat_preview_prepare image_asset_save image_reference_pack_prepare image_character_views_prepare run_command terminal_start terminal_write terminal_read terminal_stop terminal_list work_once work_begin work_peek work_show work_feed work_finish work_follow_revoke path_policy_status project_profile project_profile_save project_reference_resolve workspace_snapshot workspace_diff workspace_rollback workspace_snapshot_list cache_status cache_prune bridge_metrics_query bridge_metrics_status bridge_metrics_summary bridge_metrics_recent bridge_visualization_catalog bridge_visualize_metrics bridge_notice_status bridge_notice_history bridge_notice_drain analyze_code impact_analysis find_duplicate_symbols import_graph dependency_graph call_graph find_dead_code bridge_tool_schema bridge_tool_audit bridge_tool_query bridge_tool_action blender_validate_reference_pack blender_character_loop_status"],
  ["git",true,"Local Git executable; remote operations require the user's explicit remote and credentials","git_status git_diff git_log git_show_commit git_regression_audit git_compare_branches git_create_branch git_restore_file git_set_remote git_commit_all git_push_current_branch git_multi_repo_publish"],
  ["python",true,"Local Python installation; optional project-specific Python packages","python_validate python_symbols python_impact_analysis python_import_graph python_call_graph python_test_plan pytest_testmon python_dead_code"],
  ["windows",true,"Windows host only; local OS tools, not another MCP","windows_admin_cache_status windows_admin_storage_audit windows_admin_cache_cleanup"],
  ["host-transfer",true,"Authorized MCP client file parameters or existing bytes; no separate MCP","asset_import_files image_asset_import_files"],
  ["bridge-apps",true,"Bridge-owned local UI and snapshot/receipt operations; MCP Apps support and input artifacts required","geometry_topology_open geometry_topology_status geometry_topology_review geometry_topology_approve geometry_assembly_open geometry_topology_local_save geometry_topology_propose geometry_assembly_draft geometry_assembly_revise app_forms_v2_list app_forms_v2_open app_forms_v2_read app_forms_v2_receive gcode_workspace_open app_forms_open app_forms_receive app_runtime_v2_open app_runtime_v2_read app_runtime_open app_runtime_read geometry_workspace_import geometry_workspace_open geometry_workspace_draft geometry_viewport_open geometry_patch_open geometry_patch_validate media_annotation_evidence media_present bridge_mcp_apps_probe"],
  ["bundled-mssr",true,"Pinned MSSR package and optional local skills; no external MCP required in portable profile","bridge_cross_repo_transaction project_context_load workflow_guide_recommend workflow_guide_load workflow_guide_create project_context_audit project_context_health project_context_modularization_plan project_context_maintain project_context_initialize project_change_consistency project_context_update project_context_recover_core project_context_capture skill_catalog skill_recommend skill_route_audit skill_route_vocabulary skill_route_plan skill_bootstrap skill_context_next mssr_context_proposal_review mssr_context_ack skill_load mssr_observatory_query mssr_skill_maintenance_index mssr_trace_evidence mssr_trace_working_update mssr_trace_record mssr_observatory_epoch_start mssr_librarian_search mssr_librarian_fetch mssr_librarian_evidence_pack mssr_semantic_evidence_synthesis_preview"],
  ["bridge-transport",true,"Local Bridge/tunnel/watchdog diagnostics; explicit operation can report unavailable transport","tunnel_health bridge_health bridge_connector_catalog_compare bridge_request_restart bridge_restart_status"],
  ["bridge-release",false,"Full maintainer verification includes provider/installation-specific checks","bridge_self_check bridge_verify_all bridge_verify_status"],
  ["roblox",false,"External Roblox Studio MCP or Studio installation","roblox_mcp_status roblox_mcp_tool_list roblox_mcp_studio_list roblox_mcp_query roblox_mcp_action roblox_studio_window_capture_save roblox_screen_capture_save roblox_place_save roblox_asset_upload roblox_photo_capture_job"],
  ["blender",false,"Blender application, socket provider, or standalone MCP owner implementation","blender_status blender_open blender_scene_info blender_activity_trace blender_rig_inspect blender_ik_keyframe blender_viewport_screenshot blender_focus_review blender_review_bundle blender_animation_review blender_execute_code blender_batch_script blender_install_reference_pack blender_setup_character_references blender_mesh_topology_audit blender_viewport_capture blender_session_snapshot blender_animation_package_audit blender_skinning_deformation_audit blender_rig_retarget_plan blender_animation_retarget_candidate blender_animation_runtime_audit blender_animation_package_export blender_mesh_batch_diagnostic blender_mesh_profile_loft_candidate blender_mesh_wall_chord_audit blender_mesh_group_travel_audit blender_working_scene_gate blender_mesh_adaptive_bevel_candidate blender_mesh_multi_recess_candidate blender_mesh_profile_section blender_mesh_fit_candidate blender_mesh_wall_delta_audit blender_mesh_retriangulate_candidate blender_mesh_candidate_search blender_mesh_region_rebuild_candidate blender_mesh_interface_fit_candidate blender_mesh_surface_transition blender_mesh_semantic_segmentation blender_mesh_reference_alignment blender_mesh_multiview_compare blender_mesh_shading_audit blender_mesh_uv_regional_unwrap blender_material_batch_candidate geometry_topology_prepare geometry_assembly_prepare"],
  ["godot",false,"External Godot MCP/editor; existing-scene disk guard remains fail-closed in both profiles","godot_mcp_status godot_mcp_tool_list godot_mcp_instance_list godot_mcp_query godot_mcp_action godot_scene_open godot_scene_create godot_screen_capture_save"],
  ["bambu",false,"External Bambu Studio MCP","bambu_mcp_status bambu_mcp_tool_list bambu_mcp_reconnect bambu_mcp_tool_call"],
  ["tablet-whiteboard",false,"Optional TabletWhiteboard service","whiteboard_capture_pc_view whiteboard_latest_capture whiteboard_capture_list whiteboard_add_text whiteboard_add_svg whiteboard_add_diagram whiteboard_insert_image"],
  ["quietdesk",false,"Optional QuietDesk installation, daemon and configured QA targets","quietdesk_status quietdesk_desktop_snapshot quietdesk_desktop_coverage quietdesk_desktop_candidates quietdesk_desktop_semantic_context quietdesk_capture_view quietdesk_desktop_capture quietdesk_headless_qa quietdesk_cooperative_qa quietdesk_release_capture quietdesk_runtime_telemetry quietdesk_execute_semantic"],
  ["contentnotes",false,"Optional ContentNotes MCP executable","contentnotes_workspace_summary contentnotes_notes_search contentnotes_note_read contentnotes_graph_neighbors contentnotes_outline_read"],
  ["remote-node",false,"Configured remote SSH nodes and pinned keys","remote_node_list remote_node_status remote_node_exec remote_node_upload_file"],
  ["media-service",false,"Optional media pipeline with Python/FFmpeg and Google speech option","media_review_ingest"],
  ["jev",false,"Optional external TypeSafe/Jev credential and service","mssr_librarian_jev_select mssr_semantic_evidence_relation_review mssr_project_context_ref_split_plan"]
];
const inventory = new Map<string, ToolPortability>();
for (const [group, portable, dependency, names] of groups) {
  for (const name of names.split(/\s+/)) {
    if (inventory.has(name)) throw new Error("Duplicate tool portability entry: " + name);
    inventory.set(name, { group, portable, dependency });
  }
}
export function toolPortability(name: string): ToolPortability | undefined { return inventory.get(name); }
export function toolPortabilityInventory(): ReadonlyMap<string, ToolPortability> { return new Map(inventory); }
// Optional provider selection is an installation setting, never a tool argument.
export const providerRequirements = {
  blender: ["BRIDGE_BLENDER_EXE", "BRIDGE_BLENDER_MCP_ROOT"],
  bambu: ["BRIDGE_BAMBU_MCP_SERVER_PATH"],
  contentnotes: ["BRIDGE_CONTENTNOTES_EXE", "BRIDGE_CONTENTNOTES_WORKSPACE"],
  roblox: ["ROBLOX_STUDIO_MCP_EXE"],
  "remote-node": ["BRIDGE_REMOTE_NODES_FILE"],
  "tablet-whiteboard": ["TABLET_WHITEBOARD_URL"],
  godot: [],
} as const;
export type OptionalProvider = keyof typeof providerRequirements;
export function enabledProviderGroups(env: NodeJS.ProcessEnv = process.env): OptionalProvider[] {
  if (getBridgeToolProfile(env) === "full") return [];
  const values = (env.BRIDGE_MCP_PROVIDERS || "").split(",").map(v => v.trim()).filter(Boolean);
  const selected = [...new Set(values)].sort();
  for (const name of selected) {
    if (!Object.hasOwn(providerRequirements, name)) throw new Error("Unknown or not yet portable provider group: " + name);
    for (const key of providerRequirements[name as OptionalProvider]) {
      const value = env[key]?.trim();
      if (!value) throw new Error("Provider " + name + " requires " + key);
      if (key === "TABLET_WHITEBOARD_URL") {
        const url = new URL(value);
        const host = url.hostname.replace(/^\[|\]$/g, "");
        const privateHost = host === "localhost" || host === "::1" || (isIP(host) === 4 && (/^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) || /^172\.(1[6-9]|2[0-9]|3[01])\./.test(host)));
        if (url.protocol !== "http:" || url.username || url.password || url.search || url.hash || url.pathname !== "/" || !privateHost) throw new Error("TABLET_WHITEBOARD_URL must be a private HTTP origin without credentials");
      } else if (!path.isAbsolute(value)) throw new Error(key + " must be an absolute path");
    }
  }
  return selected as OptionalProvider[];
}
export function getProviderSelection(env: NodeJS.ProcessEnv = process.env) {
  const profile = getBridgeToolProfile(env);
  const selected = enabledProviderGroups(env);
  return { profile, selected, available: Object.keys(providerRequirements).sort(), readiness: "not-probed" as const };
}
export function configuredProviderPath(key: string, legacyDefault: string, legacyAlias?: string): string {
  if (getBridgeToolProfile() === "portable") {
    const value = process.env[key]?.trim();
    if (!value || !path.isAbsolute(value)) throw new Error(key + " must be an explicit absolute path in portable mode");
    return path.resolve(value);
  }
  return path.resolve(process.env[key]?.trim() || (legacyAlias && process.env[legacyAlias]?.trim()) || legacyDefault);
}
export function isToolEnabled(name: string, profile = getBridgeToolProfile()): boolean {
  if (profile === "full") return true;
  const entry = inventory.get(name);
  return entry?.portable === true || (!!entry && enabledProviderGroups().includes(entry.group as OptionalProvider));
}
