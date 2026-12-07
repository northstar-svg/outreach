# Expanded Loxo Actions — Design

## Intent and why

The dashboard (System B) today supports three mechanical actions: move stage,
add to campaign, data-gap audit. The team's ranking skill (System A) writes a
tier (A+/A/B/C/D) into Loxo per candidate. There is currently no bridge
between the two: System B always acts on whatever raw order a saved search
returns, with no way to act on "the top-ranked people first." The team also
wants two more real Loxo actions (add to job, list membership) that are
mechanical and should stay code-only, costing zero AI credits, same as the
existing three.

## Goals

- Add "add to job" and list-membership actions (add-to-list, remove-from-list
  as separate explicit actions) alongside the existing three.
- Let any batch action act on candidates in rank-tier order (A+ first) rather
  than raw search order, so "top 50 today" means the actual top 50.
- Expose Loxo's real structured candidate filters (owner, job status,
  workflow stage, exclude-rejected) in the action panel, not just saved
  searches/lists.
- Keep every action zero-AI-credit, code-only, consistent with the existing
  per-user-Loxo-key, no-server-DB architecture.

## Non-goals

- A shared/persisted daily send cap across teammates (explicitly deferred —
  per-click batch size plus the existing live dedup-on-enrollment check is
  the agreed mechanism; no new storage is being added for this).
- Resolving the move-stage activity-type ambiguity (pre-existing, unverified,
  documented in the README; out of scope here).
- Confirming jobs_apply's landing stage with a live test (requires creating
  real data in the customer's Loxo account; the team will confirm manually
  before relying on it for bulk use).

## Constraints

- No server-side database — all state server round-trips are stateless,
  single Loxo-API-request-per-logical-action where possible, same as today.
- Per-user Loxo API key + agency slug, sent as request headers, same pattern
  as the three existing actions.
- Batch-size guardrails stay in place for any action that enrolls/moves
  people in bulk (reuse `validateCampaignBatchSize` / batching.ts patterns).

## Approaches considered

1. **Extend the existing single `ActionPanel` component with more action
   types** (chosen). Keeps one place the team already knows; the action-type
   `<select>` grows from 3 to 6 options, and the rank-sort step becomes a
   shared pipeline stage all batch actions pass through before the
   batch-size cut. Con: `ActionPanel.tsx` grows larger; mitigated by
   extracting the rank-sort step into its own small, tested function in
   `lib/`.
2. Separate pages/components per action type. Rejected — duplicates the
   saved-search/list-selection, batch-chunking, and progress-bar plumbing
   that's already shared and tested; more surface area for the same
   capability.

## Loxo API facts this design is built on (verified live against the real
account during design)

- No endpoint sets `workflow_stage_id` directly or inserts a candidate into
  a job pipeline at an arbitrary stage. `jobs_apply` (name, email, phone
  required) is the only write path to associate an existing person with a
  new job — it looks the person up by email. A person with no email on file
  cannot be added to a job this way.
- `person_list_items_create(person_id, {person_list_id, position})` adds a
  person to a list. `person_list_items_destroy(person_id, id)` removes one
  membership (the membership's own id, not the person id) — fetched via
  `person_list_items_index(person_id)`.
- A custom Person field, `Ranking` (API key `custom_text_1`, free text),
  exists on this account and is assumed to hold the tier value (A+, A, B, C,
  D, or blank) the ranking skill writes.
- Rich structured filters exist on `candidates_index`/`people_index`:
  `person_owned_by_ids`, `job_owned_by_ids`, `job_status_ids`,
  `workflow_stage_ids`, `exclude_rejected`, `list_id`, plus Lucene full-text.

## What's left to the builder

- Exact UI copy/layout for the new action-type options and the job-add
  warning banner (content given below is the substance, not verbatim copy).
- Exact tier-ordering tie-break for candidates sharing a tier or with a
  blank/unrecognized `Ranking` value (sink to bottom, stable sort by
  whatever order they arrived in).
- Whether "add to job" needs its own saved-search/list source selector or
  reuses the existing one (reuse — consistent with other batch actions).
- Which structured filters are exposed in v1 of the filter UI (owner, job
  status, workflow stage, exclude-rejected, per the Loxo facts above) vs.
  Lucene free-text (defer free-text to a later pass; expose the four
  structured filters now since they map cleanly to dropdowns).

## Job-add warning copy (agreed content)

When "Add to job" is selected: show a banner before Run — "Only candidates
with an email on file will be added. If you'd like to add everyone selected,
including those without an email, add them to a list instead." The count of
email-missing candidates in the current selection should be shown if
knowable from the already-fetched candidate list (candidates carry
`person.emails`).

## List-action semantics (agreed)

- "Add to list" never removes the person from any list they're already on.
- "Remove from list" is a separate, explicit action — its own entry in the
  action-type selector — never a side effect of "add to list" or of a
  "move" framing.
