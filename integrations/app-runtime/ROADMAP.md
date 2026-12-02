# App Runtime roadmap
Status: D1–D6.5 operational baseline frozen by user 2026-12-02. D1/D2 shell and reload, D3 publication, D4 components, D5 recovery/retention/load, D6.1 authoring, D6.2 input, D6.3 native fixed form, D6.4 registry, D6.5 dynamic forms and recovery: implemented/verified; native dynamic display accepted, explicit dynamic send/replay deferred. Git integration remains open. No scheduled feature work.

## Demand-driven next steps
- Actual domain form: use existing catalog/renderer; complete native receipt test on explicit user submission.
- Real execution request: domain-owned adapter with permission/preflight, preview, explicit approval, idempotence, separate execution receipt. No universal dispatcher.
- New visual needs: extend data component contract through a new version only as needed.
- Authoring friction: visual editor or hybrid composition when JSON/CLI proves limiting.
- Real operational load: monitor quotas and storage; backup before publication, retention/offsite/automated backup only after operator policy.
- Release hygiene: shared integration audit, coherent commits, full check/build/tests, remote verification; keep old known-good rollback artifacts.
See REGRESSION-CONTRACT.md and CHECKLIST-STABLE.md.
