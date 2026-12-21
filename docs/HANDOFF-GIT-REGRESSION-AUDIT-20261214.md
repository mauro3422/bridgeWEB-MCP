# Git regression audit — source candidate, 2026-12-14

Owner: Bridge for authorized Git observation; MSSR portable contract and each project for accepted behavior. Source HEAD 31c1c07 with unrelated existing changes. No release version change, dist build, runtime activation, commit or push. Candidate tool git_regression_audit is registered in the existing Git module, read-only tool classification and portable inventory; live catalog does not contain it yet.

Implementation src/git-regression-audit.ts compares explicit resolved Git commits (or working tree, including untracked files); bounded coverage; no external diff/textconv, no restore. Detects removed symbols/check-label hashes, possible relocation, deleted files and contract/baseline/marker drift. Proposed canonical manifest .mssr/regression-contracts.json v1; earlier manifest protected markers retained when removed in target. Missing/unavailable evidence requires review, not proof of regression. Paths use host policy and repository containment; binary/large/nonregular/denied paths omitted explicitly. No raw test labels returned. No conversation monitoring.

Evidence:
- npm run check exit 0 (14534ms).
- node --import tsx scripts/test-git-regression-audit.mts exit0, 10/10; Git line-ending warnings only. Tests cover clean baseline, deleted symbol, replaced check, missing marker, deleted contract, possible relocation, HEAD/index preservation, historical comparison and bounded coverage.
- Real Lemonmillion base32f5eb2 target63dae08:36/36 changed files,0 omitted,9 review signals; project_tree and clear_tree_projection removed, two prior harvest QA checks removed. Does not assert that all nine signals are bugs. Historical result generated from Git without messages or current project edits.
- MSSR proposal: D:/Dev/mssr/.mssr/knowledge/operations/git-regression-contract-candidate.md, separate trace mssr-20261214074627-afb970c6-27c.

Limitations: line-oriented declarations/check-label heuristics miss same-symbol semantic modifications, asset/visual changes, some languages and test forms; historical listing only nominates candidate commits. Bounds per file/number of paths; no complete historical audit claimed. Current Bridge source locally implements provisional schema; final portable ownership/schema, project manifests migration, runtime notice/preflight integration, performance and registry/transport/full release tests remain gated. No auto-block/rollback, no false approval from Git or tests. Do not activate via mixed worktree build.

Next: portable MSSR contract with project-owned baselines and explicit decisions, generic fixture and historical comparisons across selected repos; verify actual tool registry and full release gates in isolated candidate, then deliberate runtime adoption. Preserve unrelated files and active sessions.
