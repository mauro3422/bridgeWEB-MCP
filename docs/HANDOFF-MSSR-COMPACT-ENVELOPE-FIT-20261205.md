# Handoff: MSSR compact bootstrap envelope fit — 2026-12-05

## Diagnosis
Bridge's compact first-page estimate reserves 4,000 characters for later response fields and notices. That estimate could report an indivisible required unit even when a first page containing it actually fits in the requested 12,000-character wire envelope. A different, truly oversized unit must still fail. Do not raise the global cap, truncate a required unit, or turn a partial response into a completed lifecycle gate.

## Candidate
Bridge retries planning once using the largest remaining required unit as the minimum individual fitting budget, within the caller's limits. It keeps the result only if the exact serialized response fits and it either finishes or has a progressing cursor. The next page still binds the original selection. The live service has not been changed by this work.

## Test
`scripts/test-mssr-context-continuation.mjs` reproduces the first-page false rejection at 12,000, checks exact-once delivery and preserved envelope for the whole chain, and checks a real 4,000-character context constraint still rejects. Set `BRIDGE_TEST_DIST_DIR` to a separate compiled directory to keep live dist untouched. Unchanged production documentation/verification probes may already page; the regression fixture deliberately exercises the original failure class.

This is distinct from broad semantic loading of 15,162 project-context characters and from stateless trace owner recovery. Continue those independently; do not deploy a mixed checkout on their behalf.
