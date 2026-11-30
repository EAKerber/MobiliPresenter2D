# M2D Operations — shadow pilot V5

Status: pilot proposal for review. It is advisory and does not authorize a merge, change a register state, or remove a check.

## Purpose

Exercise the dependency graph and package review on the bounded V5 evidence already recorded in PRs #661 and #665. Preserve the distinction between local Buyer evidence, hosted Preview evidence, and production authorization/publication.

## Inputs

- `tools/m2d_ops/pilot-v5-notes.json`: manually reviewed objective dependencies and evidence links. Its authority is explicitly `agent_assertion_not_verified`.
- The live snapshot workflow pins Product `main`, Product `development`, and Design System `main`, and checks that refs remain stable during capture.
- The canonical plan remains in the Design System repository; this pilot does not duplicate or edit it.

## Running the pilot

The live workflow runs the existing `snapshot`, `validate`, `status`, `reconcile`, `context`, and `candidates` commands with the pilot notes. It uploads the exact observation and derived reports as a short-lived workflow artifact so the proposal can be reviewed against pinned refs.

To reproduce locally from the Product checkout after downloading the artifact:

```sh
python tools/m2d_ops/ops.py validate /path/to/m2d-operations-observation.json --notes tools/m2d_ops/pilot-v5-notes.json
python tools/m2d_ops/ops.py context /path/to/m2d-operations-observation.json TST-002 --notes tools/m2d_ops/pilot-v5-notes.json
python tools/m2d_ops/ops.py candidates /path/to/m2d-operations-observation.json --notes tools/m2d_ops/pilot-v5-notes.json --objective
```

## Interpretation rules

1. `requires` edges are objective-level dependencies copied or explicitly normalized from the pinned plan. Slash/range shorthand requires human review; the raw source text remains in the evidence.
2. `consumes` edges attach bounded evidence to an objective; they do not close its entire DoD.
3. A whole-objective bite marked `blocked_by_member` is blocked. A `scope_kind: slice` bite must name a bounded `scope` and set `objective_completion_claim: false`; it may become `slice_review_candidate`, while still displaying objective-level dependency warnings. This state is not approval, readiness, or an instruction to execute.
4. `agent_proposal_reviewable` means required proposal fields and current members exist and are not blocked by the asserted graph. `blocked_external` means a named external prerequisite remains unresolved. Neither state is approval, readiness, or permission to integrate.
5. Unknown edges, dependency cycles, a plan-pin mismatch, or unstable refs stop interpretation. Keep gates and the conservative fallback.

## Bounded evidence

- PR #661 proves the same synthetic Admin-saved V5 `itemBase` record was used by the local Buyer projection and renderer. Its Buyer endpoint is intercepted and its store is in memory; hosted Identity/Blob, session/grant, and complete protected-route behavior are not established by this chain.
- PR #665 records Admin ON/OFF and Viewer rendering on the exact non-production Preview. It does not establish production approval or production publication.
- TST-002, TST-004, and DOM-010 remain partial unless their complete plan criteria are separately proven.

## Five bounded package slices in this pilot

The versioned notes propose five slices, each linked to its exact evidence:

1. **TST-001:** live refs, exact plan pin, 125 registered IDs, and independent tree-delta comparison. This is a readback slice, not the complete workflow-family inventory.
2. **TST-002:** local Admin save/readback to the same V5 fixture consumed and rendered by Buyer (#661). The intercepted endpoint and in-memory store remain explicit limits.
3. **DOM-010:** Admin ON/OFF and Viewer render/removal on the non-production Preview (#665). This does not imply production approval/publication.
4. **TST-004:** V5 helper assertion-to-workflow mapping from #641/#647. Preserve all gates and keep the full matrix partial.
5. **TST-022:** impact-map and historical path-case validation on the exact pilot head. This does not close the full path-to-contract-to-consumer matrix.

A slice candidate can coexist with a blocked whole-objective candidate. The report must display both facts; do not infer that the full ID is ready or complete.

## Pilot acceptance and stop rules

Review the first five package proposals. Record for each: pinned observation ID; objective slice; graph edges accepted/rejected and why; required checks and results; false blocks; missing dependencies; evidence reused or invalidated; register fields and next actions that need reconciliation.

Do not expand beyond shadow mode if any proposal hides a blocked member, invents a dependency, omits a required gate, or treats fixture/Preview evidence as hosted production proof. Do not turn the workflow result into a required check until branch rules are authoritatively readable and the policy is approved.

Success means another reviewer can reproduce the pinned observation, understand the proposal without prior chat context, see blocked-member states, and identify the exact boundaries of every evidence item. It does not mean any objective is automatically closed.

## Receipt for each reviewed package

```text
Package / slice (scope kind; objective completion claimed?):
Observation ID and source SHAs:
Plan blob:
Related objectives and before/after states:
Edges accepted / rejected with source:
Candidate and integrated SHA:
Required checks and results (links):
Negative controls:
Evidence limits:
Integrated? Published? (separate facts):
Pending work and updated next action:
Reviewer disposition:
```

## Ownership boundary

This pilot changes the Product tool and workflow only. The Design System remains the canonical plan source. Any change to its requirements needs a separate reviewed proposal.
