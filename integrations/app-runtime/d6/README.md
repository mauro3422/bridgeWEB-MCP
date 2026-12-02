# D6.1 — App Runtime component authoring library

Status: locally implemented and verified, 2026-12-02. Owner bridge-mcp / integrations/app-runtime. Trace mssr-20261202201655-8fdbf0db-5c4.

## Contract
Reuse the existing D4 V2 canonical Zod manifest schema, renderer and MCP shell; no second renderer or incompatible runtime schema. `library.mjs` exposes catalog(), component(kind, fields), example(kind,id,title), compose(apps), validateBytes(bytes), template(name), upsertApp(base, app, options). The catalog's descriptive fields are not an independent validation authority. Validate JS values before serialization, then enforce the canonical byte/schema bounds. Compiled runtime validator remains the final authority.

Seven kinds: text, metric, progress, rows, chart, table, status. Chart selection/style and table sorting/filtering are local presentation state. No HTML/JS/URLs, arbitrary actions, tool dispatch or automatic publication. Stable app and component IDs. Replacement explicitly names the existing app; same component ID must retain its kind. New ID for kind changes. Other apps are preserved. No implicit merging of partial component arrays.

Three templates: component-catalog, project-review, experiment-review. All data synthetic, replace with verified data before use. New templates must validate against both authoring and compiled server validators; no new runtime type without a separate versioned contract.

## CLI
From Bridge root:
```powershell
node integrations/app-runtime/d6/author.mjs catalog
node integrations/app-runtime/d6/author.mjs templates
node integrations/app-runtime/d6/author.mjs example chart
node integrations/app-runtime/d6/author.mjs template project-review
node integrations/app-runtime/d6/author.mjs validate candidate.json
node integrations/app-runtime/d6/author.mjs merge base.json candidate.json
node integrations/app-runtime/d6/author.mjs merge base.json candidate.json --replace project-review
```
Output is JSON to stdout; the CLI never writes a manifest. Candidate for merge must contain one app. Do not redirect stdout over an input or live manifest. Explicit operator publication uses the existing D5 CAS publisher with reviewed expected revision and separate candidate file. No publication was performed for D6.1.

## Verification
`node integrations/app-runtime/d6/test-library.mjs dist`: PASS all 7 kinds, 3 templates, source/compiled parity, strict unknown fields/NaN/Infinity rejection, duplicate IDs, explicit same-app replacement, stable kind, bounded CLI read, original input preservation. Suite term_1796242703492_16 exit0 also D4 schema, real Edge chart/table interaction and MCP iframe handshake/reload fixture. Final authoring test rerun exit0 after validating JS inputs prior to serialization. Existing schema, renderer, shell, compiled runtime and both active manifests SHA unchanged; both readiness checks passed. No production restart, commit, push, live D6 widget publication or human acceptance claim.

## Next gate D6.2
Design explicit typed input and action intent protocol: local edit state, submit only on user action, revision binding, validation, cancellation, error and retry, no arbitrary execution. Qualify with isolated fixtures and explicit read/write boundaries before considering a versioned MCP resource. D6.1 remains reusable without new tools.

## D6.2 — typed forms verified in isolation
Five native field types, strict revision-bound proposals, preview/confirm/cancel, uncertain delivery retry, and host-message adapter. Four-test suite term_1796243669594_30 exit0. See [forms contract and tests](forms/README.md). No live resource or manifest changes; next D6.3 versioned MCP integration. Trace mssr-20261202203112-73db8c69-e9a.

## D6.4 — dynamic forms registry candidate
Verified isolated registry, CAS publication, versioned definitions, transactionally validated receipt, same renderer for three synthetic forms, CLI and six-test regression suite. No deployment. See [registry contract](registry/README.md). Next D6.5 distinct MCP integration. Trace mssr-20261202210337-b57c3bb6-ec2.

## D6.5 — dynamic forms backend active
New immutable V2 forms resource and four tools, isolated suite and guarded live activation passed; operator backup/recovery implemented, initial backup verified. Direct catalog refresh/native acceptance pending. See registry README and docs/HANDOFF-APP-FORMS-D65-20261202.md. Trace mssr-20261202215953-79ee1c9c-359.
