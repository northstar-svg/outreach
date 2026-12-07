# Expanded Loxo Actions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add add-to-job, add-to-list, remove-from-list, and rank-tier-aware
batch ordering to the Loxo ops dashboard, plus structured candidate filters,
all code-only (zero AI credits), matching the existing per-user-key/no-DB
architecture.

**Architecture:** Extend `LoxoClient` with four new methods and two new
fields on the existing `LoxoCandidate` type, add a pure `sortByRank`
utility, add three new API routes following the exact `withLoxoClient` /
`describeLoxoError` / one-batch-per-request pattern the three existing
action routes already use, and extend `ActionPanel` with three new
action-type options plus a job-add warning banner and rank-aware ordering.
No new resource types: "list" actions reuse the existing
`listSavedSearches()` / person-list plumbing (Loxo's "saved search" and
"list" are the same resource in this app already).

**Tech Stack:** Next.js (App Router), TypeScript, Vitest + Testing Library
— unchanged from the rest of the repo.

**Spec:** `docs/superpowers/specs/2026-12-07-expanded-actions-design.md`

## Global Constraints

- No server-side database or new persistent storage of any kind.
- Every Loxo call is authenticated via the caller's own `X-Loxo-Api-Key` /
  `X-Loxo-Agency-Slug` headers (never a shared/service credential).
- Every new action route: one batch per request (client owns chunking,
  same as `move-stage`/`campaign-add`), `withLoxoClient` for
  auth/error-mapping, `describeLoxoError(error)` — never raw
  `error.message` — inside any per-item/per-batch catch block, and a
  `console.log` observability line before the final return.
- "Add to list" never removes a person from any list they're already on.
  "Remove from list" is always a separate, explicit action.
- Batch actions act on candidates in rank-tier order (A+, A, B, C, D, then
  blank/unrecognized) before any batch-size cut is applied.

## Review Focus

- A candidate missing `custom_text_1` (no ranking assigned yet) must sort
  to the bottom, not crash or sort first (empty string < "A+" lexically
  would be wrong without explicit handling).
- A candidate missing an email must be excluded from "add to job" with a
  visible count, not silently dropped or silently sent with an empty
  email string to `jobs_apply`.
- Removing a person from a list they are not actually a member of (stale
  UI state, double-click) must fail as a clean per-person failure, not
  crash the whole batch.
- The `jobs` list offered as an "add to job" target must exclude the
  current role's own job (adding someone to the job pipeline they're
  already in via this action isn't meaningful) — or at minimum not be
  structured plan to break if it isn't filtered.
- A `custom_text_1` value that isn't one of A+/A/B/C/D (typo, legacy
  value, "N/A") must be treated the same as blank — sink to bottom —
  never crash the sort or silently sort as if it were a known tier.

---

### Task 1: Candidate ranking and list-membership data

**Files:**
- Modify: `src/lib/loxo/types.ts`
- Modify: `src/lib/loxo/client.ts` (`RawLoxoPerson`, `parseCandidate`)
- Test: `tests/lib/loxo/client.test.ts`

**Interfaces:**
- Produces: `LoxoCandidate.ranking: string` (raw `custom_text_1` value,
  `""` when absent/null) and `LoxoCandidate.listIds: string[]` (raw
  `list_ids`, stringified, `[]` when absent) — confirmed live fields on
  this account's real `people_index` response (`custom_text_1: "B"`,
  `list_ids: [728668]`, both flat top-level keys on the person object, not
  nested).

- [ ] **Step 1: Write the failing test**

```ts
it("parses a candidate's ranking and list memberships from the raw person record", () => {
  const raw = {
    candidates: [
      {
        id: 1,
        person: { id: 10, name: "A", custom_text_1: "B", list_ids: [728668, 900] },
      },
      { id: 2, person: { id: 11, name: "C" } }, // no ranking, no lists
    ],
  };
  const fetchMock = vi.fn().mockResolvedValue(jsonResponse(raw));
  const client = new LoxoClient("k", "acme-staffing", fetchMock);

  return client.getJobCandidates("job1").then((candidates) => {
    expect(candidates[0].ranking).toBe("B");
    expect(candidates[0].listIds).toEqual(["728668", "900"]);
    expect(candidates[1].ranking).toBe("");
    expect(candidates[1].listIds).toEqual([]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/lib/loxo/client.test.ts -t "ranking and list memberships"`
Expected: FAIL — `ranking`/`listIds` undefined, not `"B"`/`["728668","900"]`.

- [ ] **Step 3: Add fields and parsing**

In `src/lib/loxo/types.ts`, add to `LoxoCandidate`: `ranking: string;` and
`listIds: string[];`.

In `src/lib/loxo/client.ts`, add to `RawLoxoPerson`:
`custom_text_1?: string | null; list_ids?: Array<number | string>;`. In
`parseCandidate`, set `ranking: person?.custom_text_1 ?? ""` and
`listIds: (person?.list_ids ?? []).map(String)`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/lib/loxo/client.test.ts`
Expected: PASS, all existing tests in the file still pass.

- [ ] **Step 5: Commit**

```bash
git add src/lib/loxo/types.ts src/lib/loxo/client.ts tests/lib/loxo/client.test.ts
git commit -m "feat: parse candidate ranking tier and list memberships from Loxo"
```

---

### Task 2: Rank-tier sort utility

**Files:**
- Create: `src/lib/ranking.ts`
- Test: `tests/lib/ranking.test.ts`

**Interfaces:**
- Consumes: `LoxoCandidate` from Task 1 (`.ranking: string`).
- Produces: `sortByRank<T extends { ranking: string }>(items: T[]): T[]` —
  a new array, stable within a tier, A+ first, blank/unrecognized last.
  Used by `ActionPanel` (Task 7) before any batch-size cut.

- [ ] **Step 1: Write the failing test**

```ts
import { sortByRank } from "../../src/lib/ranking";

it("sorts A+ first, then A/B/C/D, blank and unrecognized values last, stable within a tier", () => {
  const items = [
    { id: "1", ranking: "C" },
    { id: "2", ranking: "A+" },
    { id: "3", ranking: "" },
    { id: "4", ranking: "A" },
    { id: "5", ranking: "weird-value" },
    { id: "6", ranking: "A+" },
  ];
  const sorted = sortByRank(items).map((i) => i.id);
  expect(sorted).toEqual(["2", "6", "4", "1", "3", "5"]);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/lib/ranking.test.ts`
Expected: FAIL — module `src/lib/ranking.ts` does not exist.

- [ ] **Step 3: Implement `sortByRank` in `src/lib/ranking.ts`**

A tier-order lookup (`{"A+": 0, A: 1, B: 2, C: 3, D: 4}`), unknown/blank
values get `Number.POSITIVE_INFINITY`. Sort a *copy* of the input array
(`[...items].sort(...)`) by that lookup value — `Array.prototype.sort` is
stable per the JS spec, which gives the required "stable within a tier"
behavior for free.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/lib/ranking.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/ranking.ts tests/lib/ranking.test.ts
git commit -m "feat: add rank-tier sort utility"
```

---

### Task 3: LoxoClient — add to job, add/remove list membership

**Files:**
- Modify: `src/lib/loxo/client.ts`
- Test: `tests/lib/loxo/client.test.ts`

**Interfaces:**
- Produces:
  `applyCandidateToJob(jobId: string, candidate: { name: string; email: string; phone: string }): Promise<void>`
  `addPersonToList(personId: string, listId: string): Promise<void>`
  `removePersonFromList(personId: string, listId: string): Promise<void>`

- [ ] **Step 1: Write the three failing tests**

```ts
describe("LoxoClient#applyCandidateToJob", () => {
  it("POSTs name/email/phone to the job's apply endpoint", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    const client = new LoxoClient("k", "acme-staffing", fetchMock);
    await client.applyCandidateToJob("job1", { name: "Jane Doe", email: "j@x.com", phone: "555" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("https://app.loxo.co/api/acme-staffing/jobs/job1/apply");
    expect((init as RequestInit).method).toBe("POST");
    expect(JSON.parse((init as RequestInit).body as string)).toEqual({
      name: "Jane Doe",
      email: "j@x.com",
      phone: "555",
    });
  });
});

describe("LoxoClient#addPersonToList", () => {
  it("POSTs person_id to the list's items endpoint", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    const client = new LoxoClient("k", "acme-staffing", fetchMock);
    await client.addPersonToList("person1", "list1");
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("https://app.loxo.co/api/acme-staffing/person_list_items");
    expect(JSON.parse((init as RequestInit).body as string)).toEqual({
      person_id: "person1",
      person_list_item: { person_list_id: "list1" },
    });
  });
});

describe("LoxoClient#removePersonFromList", () => {
  it("looks up the membership id for the target list, then deletes it", async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (String(url).includes("/person_list_items?person_id=")) {
        return Promise.resolve(
          jsonResponse({ result: [{ id: 555, person_list_id: 999 }, { id: 556, person_list_id: 111 }] })
        );
      }
      return Promise.resolve(new Response(null, { status: 204 }));
    });
    const client = new LoxoClient("k", "acme-staffing", fetchMock);
    await client.removePersonFromList("person1", "111");
    const deleteCall = fetchMock.mock.calls.find((c) => (c[1] as RequestInit)?.method === "DELETE");
    expect(deleteCall).toBeDefined();
    expect(String(deleteCall![0])).toContain("/person_list_items/556");
  });

  it("throws a clear error when the person isn't a member of that list", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ result: [] }));
    const client = new LoxoClient("k", "acme-staffing", fetchMock);
    await expect(client.removePersonFromList("person1", "111")).rejects.toThrow(
      "not a member of that list"
    );
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/lib/loxo/client.test.ts -t "applyCandidateToJob|addPersonToList|removePersonFromList"`
Expected: FAIL — none of the three methods exist yet.

- [ ] **Step 3: Implement the three methods in `src/lib/loxo/client.ts`**

```ts
// Ruling (unverified write path, same category as moveCandidateStage):
// the MCP tool for this account exposes "apply to job" as job_id + name +
// email + phone with no separate "existing candidate id" field — Loxo
// looks the person up by email server-side. This assumes Loxo's REST API
// exposes the same operation at POST /jobs/{id}/apply. Cost if wrong: the
// call 404s/400s cleanly (caught as a per-candidate failure), not a
// silent no-op or data corruption.
async applyCandidateToJob(
  jobId: string,
  candidate: { name: string; email: string; phone: string }
): Promise<void>

// POST /person_list_items with { person_id, person_list_item: { person_list_id } }
// — matches person_list_items_create's parameter shape exactly (position
// omitted: appends to the end of the list, Loxo's own default).
async addPersonToList(personId: string, listId: string): Promise<void>

// Ruling (unverified REST shape): person_list_items_destroy takes the
// membership's own id, not (person_id, list_id) — so removal is a
// look-up-then-delete: GET /person_list_items?person_id={personId} (shape
// assumed from person_list_items_index's person_id-only input), find the
// row whose person_list_id matches, then DELETE
// /person_list_items/{that row's id}. Two Loxo calls per person removed —
// accepted here because remove-from-list is the plan's explicitly
// lower-volume, deliberate action (see design doc), not a high-frequency
// bulk path like campaign-add. Throws a plain Error("... not a member of
// that list") when no matching row is found, so the route surfaces a
// clear per-person failure instead of a confusing 404 from a DELETE that
// never happened.
async removePersonFromList(personId: string, listId: string): Promise<void>
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/lib/loxo/client.test.ts`
Expected: PASS, full file green.

- [ ] **Step 5: Commit**

```bash
git add src/lib/loxo/client.ts tests/lib/loxo/client.test.ts
git commit -m "feat: add applyCandidateToJob, addPersonToList, removePersonFromList to LoxoClient"
```

---

### Task 4: Add-to-job API route

**Files:**
- Create: `src/app/api/actions/add-to-job/route.ts`
- Test: `tests/api/actions/add-to-job.test.ts`

**Interfaces:**
- Consumes: `withLoxoClient`, `RouteValidationError`, `describeLoxoError`
  from `src/lib/server/withLoxoClient.ts` (Task patterns identical to
  `move-stage`/`campaign-add`); `client.applyCandidateToJob` from Task 3.
- Produces: `POST /api/actions/add-to-job` — body
  `{ targetJobId: string; candidates: Array<{ candidateId: string; name: string; email: string; phone: string }> }`
  (the client sends full candidate records, not just ids, because
  `applyCandidateToJob` needs name/email/phone and the route has no other
  way to look them up without an extra Loxo call per person). Response:
  `{ total, succeeded, failed, failures: Array<{ candidateId, error }> }`
  — same shape as `move-stage`'s response.

- [ ] **Step 1: Write the failing tests**

```ts
test("returns 400 when targetJobId or candidates is missing", ...);
test("applies every candidate and reports succeeded/failed counts", async () => {
  // mock applyCandidateToJob resolving for 2, rejecting (plain Error) for 1
  // assert total 3, succeeded 2, failed 1, failures[0].error matches the plain message
});
test("never leaks a raw Loxo error body through a per-candidate failure message", async () => {
  // mock applyCandidateToJob rejecting with new LoxoApiError(500, "<html>...</html>")
  // assert body.failures[0].error does not contain the raw body, contains "500"
  // (same vi.resetModules()-before-import-LoxoApiError pattern as
  // tests/api/actions/move-stage.test.ts's leak test — read that test
  // first and follow its exact ordering, a prior session got this wrong
  // once already)
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/api/actions/add-to-job.test.ts`
Expected: FAIL — route module does not exist.

- [ ] **Step 3: Implement the route**

Validate `targetJobId` and a non-empty `candidates` array
(`RouteValidationError(400, ...)` otherwise). Loop `candidates`, call
`client.applyCandidateToJob(targetJobId, { name, email, phone })` per
item, collect `failures` via `describeLoxoError(error)` exactly like
`move-stage/route.ts`'s loop. `console.log("add_to_job_batch", { targetJobId, total, succeeded, failed })`
before the final return.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/api/actions/add-to-job.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/app/api/actions/add-to-job/route.ts tests/api/actions/add-to-job.test.ts
git commit -m "feat: add add-to-job action route"
```

---

### Task 5: Add-to-list and remove-from-list API routes

**Files:**
- Create: `src/app/api/actions/add-to-list/route.ts`
- Create: `src/app/api/actions/remove-from-list/route.ts`
- Test: `tests/api/actions/add-to-list.test.ts`
- Test: `tests/api/actions/remove-from-list.test.ts`

**Interfaces:**
- Consumes: `client.addPersonToList` / `client.removePersonFromList` from
  Task 3.
- Produces: `POST /api/actions/add-to-list` and
  `POST /api/actions/remove-from-list`, both body
  `{ listId: string; personIds: string[] }`, response shape identical to
  `move-stage`'s (`total/succeeded/failed/failures`).

- [ ] **Step 1: Write the failing tests**

For each route: a 400-on-missing-fields test, a succeeded/failed-counts
test (mock resolving for some ids, rejecting a plain `Error` for others),
and a raw-body-leak test identical in structure to Task 4's third test
(same `vi.resetModules()`-before-import ordering).

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/api/actions/add-to-list.test.ts tests/api/actions/remove-from-list.test.ts`
Expected: FAIL — neither route exists.

- [ ] **Step 3: Implement both routes**

Same loop/`describeLoxoError`/`console.log` shape as `campaign-add/route.ts`
(without the enrolled-dedup pre-check — list membership idempotency is not
confirmed and this plan doesn't assume it; a duplicate add or a remove of
a non-member surfaces as a normal per-person failure via
`removePersonFromList`'s "not a member of that list" error). Log keys:
`"add_to_list_batch"` / `"remove_from_list_batch"`, each with
`{ listId, total, succeeded, failed }`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/api/actions/add-to-list.test.ts tests/api/actions/remove-from-list.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/app/api/actions/add-to-list src/app/api/actions/remove-from-list tests/api/actions/add-to-list.test.ts tests/api/actions/remove-from-list.test.ts
git commit -m "feat: add add-to-list and remove-from-list action routes"
```

---

### Task 6: Structured candidate filters — client method and route

**Files:**
- Modify: `src/lib/loxo/client.ts`
- Modify: `src/app/api/roles/[roleId]/options/route.ts`
- Create: `src/app/api/candidates/search/route.ts`
- Test: `tests/lib/loxo/client.test.ts`
- Test: `tests/api/candidates/search.test.ts`
- Test: `tests/api/roles/options.test.ts` (extend existing)

**Interfaces:**
- Produces:
  `LoxoClient.searchCandidates(filters: { ownerIds?: string[]; jobStatusIds?: string[]; workflowStageIds?: string[]; excludeRejected?: boolean }): Promise<LoxoCandidate[]>`
  (GET `/candidates` with `person_owned_by_ids[]`, `job_status_ids[]`,
  `workflow_stage_ids[]`, `exclude_rejected` query params — confirmed
  real params on `candidates_index`). `GET /api/candidates/search?ownerIds=..&jobStatusIds=..&workflowStageIds=..&excludeRejected=true`
  returns `{ candidates: LoxoCandidate[] }`, same `withLoxoClient` pattern
  as every other route. `options` route gains `owners: NamedOption[]` (via
  a new `LoxoClient.listUsers()` thin wrapper over the confirmed
  `/users` list endpoint — same `{ id, name }` shape as every other
  `NamedOption`), `jobStatuses: NamedOption[]` (confirmed
  `/job_statuses` endpoint), and `jobs: NamedOption[]` (the existing
  `client.listOpenJobs()`, already used by `/api/roles` — reused here, not
  refetched client-side — filtered in this route to exclude the current
  `roleId` so a role never appears as its own "add to job" target)
  alongside the existing `savedSearches` / `campaigns` / `workflowStages`.
  **This is the single source for `jobs`** — Task 7 consumes it directly
  and makes no separate fetch.

- [ ] **Step 1: Write the failing client test**

```ts
it("builds the structured query params for searchCandidates", async () => {
  const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ candidates: [] }));
  const client = new LoxoClient("k", "acme-staffing", fetchMock);
  await client.searchCandidates({
    ownerIds: ["1", "2"],
    jobStatusIds: ["5"],
    workflowStageIds: ["9"],
    excludeRejected: true,
  });
  const url = new URL(String(fetchMock.mock.calls[0][0]));
  expect(url.searchParams.getAll("person_owned_by_ids[]")).toEqual(["1", "2"]);
  expect(url.searchParams.getAll("job_status_ids[]")).toEqual(["5"]);
  expect(url.searchParams.getAll("workflow_stage_ids[]")).toEqual(["9"]);
  expect(url.searchParams.get("exclude_rejected")).toBe("true");
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/lib/loxo/client.test.ts -t "searchCandidates"`
Expected: FAIL — method does not exist.

- [ ] **Step 3: Implement `searchCandidates` and `listUsers` in `src/lib/loxo/client.ts`**

`searchCandidates` builds a `URLSearchParams` from whichever filters are
present (omit absent ones entirely — an empty `ownerIds` array sends no
`person_owned_by_ids[]` params at all, not an empty one), GETs
`/candidates?...`, parses the `{ candidates: RawLoxoCandidate[] }` shape
with the existing `parseCandidate`. `listUsers(): Promise<NamedOption[]>`
GETs `/users`, maps `{ result: Array<{ id, name }> }` the same way
`listWorkflowStages` does. Also add `listJobStatuses(): Promise<NamedOption[]>`
the same way, over the confirmed `/job_statuses` endpoint — both are
one-line wrappers, written together in this step.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/lib/loxo/client.test.ts`
Expected: PASS.

- [ ] **Step 5: Write the failing route tests**

`tests/api/candidates/search.test.ts`: a 200 test asserting the route
passes parsed query-string filters through to `searchCandidates` and
returns `{ candidates }`. Extend `tests/api/roles/options.test.ts` with an
assertion that the response now also includes `owners`, `jobStatuses`,
and `jobs` (the latter excluding an open job whose id matches the
request's own `roleId`).

- [ ] **Step 6: Run route tests to verify they fail**

Run: `npx vitest run tests/api/candidates/search.test.ts tests/api/roles/options.test.ts`
Expected: FAIL — new route missing; options response missing new keys.

- [ ] **Step 7: Implement the route and extend options**

`src/app/api/candidates/search/route.ts`: `withLoxoClient`, parse
`ownerIds`/`jobStatusIds`/`workflowStageIds` as repeated query params and
`excludeRejected` as `"true"`/absent, call `client.searchCandidates`,
return `{ candidates }`. In `options/route.ts`, add `client.listUsers()`,
`client.listJobStatuses()`, and `client.listOpenJobs()` to the existing
`Promise.all`, return them as `owners` / `jobStatuses` /
`jobs: (await client.listOpenJobs()).filter(j => j.id !== roleId)`.

- [ ] **Step 8: Run tests to verify they pass**

Run: `npx vitest run tests/api/candidates/search.test.ts tests/api/roles/options.test.ts`
Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add src/lib/loxo/client.ts src/app/api/roles/\[roleId\]/options/route.ts src/app/api/candidates/search tests/lib/loxo/client.test.ts tests/api/candidates/search.test.ts tests/api/roles/options.test.ts
git commit -m "feat: add structured candidate filters (owner, job status, workflow stage, exclude rejected)"
```

---

### Task 7: ActionPanel — new action types, rank ordering, job-add warning

**Files:**
- Modify: `src/components/ActionPanel.tsx`
- Modify: `src/app/dashboard/[roleId]/page.tsx`
- Test: `tests/ui/ActionPanel.test.tsx`

**Interfaces:**
- Consumes: `sortByRank` (Task 2), the three new routes (Tasks 4–5),
  `owners`/`jobStatuses`/`jobs` (Task 6's extended options route — already
  filtered to exclude the current role, no further filtering needed here)
  and the existing `savedSearches` (now also used as the list picker for
  add-to-list/remove-from-list — same data, no new fetch), all passed down
  from `RoleActionPanel`.
- Produces: `ActionPanel` gains three new props: `jobs: NamedOption[]`,
  `owners: NamedOption[]`, `jobStatuses: NamedOption[]`.

- [ ] **Step 1: Write the failing tests**

```ts
test("shows the email-missing warning and count when add_to_job is selected", async () => {
  // render with a saved search whose candidates include 1 of 3 missing email
  // select "Add to job" action type, pick a target job
  // assert screen shows text matching /1 of 3.*no email|without an email/i
});

test("sorts candidates by rank tier before applying the batch-size cut", async () => {
  // mock the candidates list with mixed rankings, batchSize smaller than total
  // run a campaign_add action; assert the request body's personIds/batch order
  // matches rank order (A+ first), not the raw list order
});

test("add-to-list and remove-from-list are selectable action types and post to the right routes", async () => {
  // select add_to_list, run; assert fetch called with /api/actions/add-to-list
  // select remove_from_list, run; assert fetch called with /api/actions/remove-from-list
});

test("switching the candidate source to filtered search calls /api/candidates/search with the chosen filters", async () => {
  // toggle source from "saved search" to "filtered search"
  // pick an owner and check "exclude rejected"
  // assert a GET to /api/candidates/search with ownerIds/excludeRejected in the query string
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/ui/ActionPanel.test.tsx`
Expected: FAIL — new action types/props/behavior don't exist yet.

- [ ] **Step 3: Implement the changes in `src/components/ActionPanel.tsx`**

First, widen the file's local `SearchCandidate` interface (currently
`{ id: string; personId: string }`) to match what
`/api/saved-searches/{id}/candidates` already actually returns — the full
`LoxoCandidate` shape (`name`, `email`, `phone`, `ranking`, `listIds`
included) — since the email-missing count and `sortByRank` both need
fields this narrower local type currently hides. Import `LoxoCandidate`
from `../lib/loxo/types` and use it directly in place of the local
`SearchCandidate` interface.

Add a candidate-source toggle (two radio buttons or a `<select>`,
"Saved search" / "Filtered search", default "Saved search"). When
"Filtered search" is chosen, render `<select>`s for `owners` and
`jobStatuses` plus a `workflowStages`-driven stage filter and an
"exclude rejected" checkbox, and fetch candidates via
`GET /api/candidates/search?...` (built from the selected filter values)
in place of the saved-search preview/batch fetch — same downstream
handling either way (`sortByRank`, batching, request bodies below) once
the candidate list is in hand.

Extend `ActionType` to
`"move_stage" | "campaign_add" | "add_to_job" | "add_to_list" | "remove_from_list" | "data_gap_audit"`
and `ACTION_ROUTES` with the three new paths. Add `<option>`s for the
three new types in the action-type `<select>`. For `add_to_job`: render a
target-job `<select>` from the `jobs` prop, and — once the saved search's
candidate list is fetched for the preview count — compute and show
`candidates.filter(c => !c.email.trim()).length` against the total, with
the exact copy from the design doc ("Only candidates with an email on
file will be added. If you'd like to add everyone selected, including
those without an email, add them to a list instead."). For
`add_to_list`/`remove_from_list`: reuse the existing `savedSearchId`
`<select>` as the list picker (same `savedSearches` prop — no new prop).
In `runBatchAction`, after fetching the full candidate list and before
`chunkArray`, call `idsForBatching = sortByRank(candidates).map(...)`
instead of `candidates.map(...)` directly — sort the `LoxoCandidate[]`
array itself by rank first, then map to the id shape each action needs
(`.personId` for campaign_add/add_to_job/add_to_list/remove_from_list,
`.id` for move_stage). Request bodies: `add_to_job` sends
`{ targetJobId, candidates: batch.map(c => ({ candidateId: c.id, name: c.name, email: c.email, phone: c.phone })) }`
(needs the full `LoxoCandidate`, not just an id — thread the full
objects through this one action type's batch, not just ids);
`add_to_list`/`remove_from_list` send `{ listId: savedSearchId, personIds: batch }`.

- [ ] **Step 4: Update `src/app/dashboard/[roleId]/page.tsx`**

Extend the `RoleOptions` interface with `owners: NamedOption[]`,
`jobStatuses: NamedOption[]`, and `jobs: NamedOption[]` (all three already
present on the `/api/roles/[roleId]/options` response per Task 6 — no new
fetch here, just widen the type and pass the three fields straight
through as new `ActionPanel` props).

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run tests/ui/ActionPanel.test.tsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/components/ActionPanel.tsx src/app/dashboard/\[roleId\]/page.tsx tests/ui/ActionPanel.test.tsx
git commit -m "feat: wire add-to-job/add-to-list/remove-from-list and rank ordering into ActionPanel"
```

---

### Task 8: README and full-suite verification

**Files:**
- Modify: `README.md`

- [ ] **Step 1: Update README**

Add the three new actions to the feature list. Add to "Before you rely on
this for production use": the `jobs_apply` REST path and the
`removePersonFromList` lookup-then-delete path are both unverified
assumptions (same category as the existing move-stage note) — smoke-test
one real add-to-job and one real list-remove before team-wide rollout.
Note the rank-tier sort assumes `custom_text_1` holds exactly
A+/A/B/C/D (confirmed live on this account) — a differently-configured
agency would need `sortByRank`'s tier map adjusted.

- [ ] **Step 2: Run the full suite, tsc, and build**

Run: `npx vitest run && npx tsc --noEmit && npm run build`
Expected: full suite green, `tsc` clean, `next build` clean — this is the
task that catches any cross-task interface drift (e.g. `ActionPanel`
prop types vs. what `page.tsx` actually passes).

- [ ] **Step 3: Commit**

```bash
git add README.md
git commit -m "docs: document the new actions and their unverified Loxo write paths"
```
