// Direct shell entry points only. Not a sandbox for arbitrary scripts.
export function checkBambuCommand(command: string) {
  const studio = /(?:^|[\s"'\\/])bambu[-_ ]?studio(?:\.exe)?(?=["'\s]|$)/i;
  const slice = /(?:^|[\s"'])--(?:slice|export-3mf|export-gcode)(?=[=\s"']|$)/i;
  const probe = /(?:^|[\s"'\\/])headless_ab_probe\.py(?=["'\s]|$)/i;
  if ((studio.test(command) && slice.test(command)) || (probe.test(command) && /--input\b/i.test(command))) {
    throw new Error("BAMBU_MCP_REQUIRED: inspect bambu_mcp_tool_list first. Use bambu_slice_headless_save on a QA copy, then bambu_slice_quality_inspect. For missing coverage extend the provider. Do not bypass startup checks.");
  }
}

export function bambuCapabilities(tools: readonly { name: string }[]) {
  const groups = {
    slice: /headless|slice_batch|slice_matrix/,
    profiles: /profile|preset|calibration/,
    startupAndPrint: /preflight|print_lan|print_prepare|print_submit|startup/,
    evidence: /cache|bead_render|slice_quality|slice_compare|slice_local_path/,
    costAndPurge: /purge|budget|estimate|flush/,
  };
  return Object.fromEntries(Object.entries(groups).map(([key, regex]) =>
    [key, tools.filter(tool => regex.test(tool.name)).map(tool => tool.name)]));
}
