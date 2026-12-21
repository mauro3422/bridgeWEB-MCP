type Entry = {
  name: string;
  inputSchema?: unknown;
  metadata?: { portability?: {group: string}; family: string; role: string; lifecycle: string; preferredTool?: string; aliasOf?: string };
};
export const reuseFields = {
  type: "array", maxItems: 16, items: { type: "string", pattern: "^[A-Za-z_][A-Za-z0-9_]{0,63}$" },
  description: "Desired input keys for reuse/extension review. No values or prompts.",
};
export const reuseInput = {
  type: "object", additionalProperties: false,
  properties: { family: { type: "string", maxLength: 80 }, fields: reuseFields,
    tool: { type: "string", maxLength: 120 } },
};

export function reuseReview(catalog: readonly Entry[], raw: unknown, domains: readonly string[] = []) {
  const request = (raw ?? {}) as { family?: string; fields?: string[]; tool?: string };
  const fields = Array.isArray(request.fields) ? request.fields.slice(0,16).filter(x =>
    typeof x === "string" && /^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(x)) : [];
  const groups = request.family ? [request.family] : domains;
  const scoped = catalog.filter(t => request.tool ? t.name === request.tool :
    !groups.length || groups.includes(t.metadata?.family ?? "") ||
      groups.includes(t.metadata?.portability?.group ?? ""));

  const candidates = scoped.flatMap(t => {
    const meta = t.metadata;
    if (meta?.lifecycle === "deprecated" || ["fallback","alias"].includes(meta?.role ?? "")) return [];
    const props = (t.inputSchema as {properties?: Record<string, unknown>} | undefined)?.properties;
    if (!props) return [];
    const missing = fields.filter(key => !Object.hasOwn(props,key));
    if (request.tool !== t.name && (!fields.length || missing.length === fields.length)) return [];
    return [{ tool: t.name, extra: Object.keys(props).length - fields.length + missing.length, missing, action: missing.length ? "review-extension" : "review-reuse" }];
  }).sort((a,b) => a.missing.length-b.missing.length || a.extra-b.extra || a.tool.localeCompare(b.tool));
  const selected = scoped.find(t => t.name === request.tool)?.metadata;
  return {
    families: [...new Set(scoped.map(t => t.metadata?.family).filter(Boolean))].slice(0,8),
    scopeSize: scoped.length, preferred: selected?.preferredTool ?? selected?.aliasOf,
    candidates: candidates.slice(0,5).map(({extra, ...candidate}) => candidate),
    catalogs: catalog.filter(t => t.name.endsWith("_mcp_tool_list")).map(t => t.name).slice(0,10),
    policy: "Check semantics, permissions and live schemas before scripting. Extend near matches. Review recurring gaps via bridge_tool_audit. No automatic execution or promotion.",
  };
}
