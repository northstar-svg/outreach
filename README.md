# Loxo Ops Dashboard

A small, team-shared dashboard for recruiting-ops work on top of Loxo: see
all open roles with key metrics in one place, and run mechanical Loxo
actions (move candidates between stages, add candidates to a campaign,
audit for missing contact data) with a click instead of asking an AI chat
to do it turn by turn.

This app does no AI/ranking work itself — that stays in your team's shared
Claude project. This app only talks to Loxo's API directly, so clicking an
action here costs nothing beyond the Loxo API call itself.

## Important: there is no login system

This app has **no accounts, no allowlist, and no database.** The only thing
gating access is the dashboard's URL itself. Anyone with the link can open
it — though they can only do anything useful once they've entered their
own valid Loxo API key, and only within whatever that key's own Loxo
permissions already allow.

**Treat the deployed URL as team-confidential.** Don't post it anywhere
outside the team, and don't link it from a public page. There's no way to
revoke one specific person's access short of redeploying at a new URL —
if someone shouldn't have access anymore, that's the only lever.

Each person's Loxo API key — and their Loxo **agency slug** (see below) —
lives only in their own browser (local storage). Both are sent with each
request to this app's own API routes, which use them to call Loxo
directly and never store or log either server-side. If you ever need to
switch accounts or re-enter a key, click **Change key** at the top of the
dashboard.

## Before you rely on this for production use

This app's calls to Loxo's REST API (`src/lib/loxo/client.ts`) were built
and corrected against one real Loxo account's live data, using a Loxo
connector available during development — not against Loxo's own written
API reference, which wasn't reachable from that session. Most endpoints
were confirmed this way (jobs, candidates, workflow stages, person lists,
campaigns, campaign recipients, activity types). Two things remain
**unverified** and should be smoke-tested against one real, low-stakes job
before team-wide rollout:

- **Move stage**: the underlying Loxo data shows pipeline-stage changes
  are normally recorded as activity events (sometimes several different
  activity types can trigger the same stage), not as a single "set stage"
  field. This app calls a direct stage-set endpoint, which may or may not
  exist as such in Loxo's real write API. If it doesn't, move-stage
  actions will fail cleanly (reported as per-candidate failures, not silent
  no-ops) rather than corrupt anything — but confirm with one test
  candidate first.
- **Reply rate**: Loxo's campaign-recipients data has no sent/replied
  timestamps, so "replied" here means "has at least one logged *Responded*
  activity," with no check that it happened after that specific campaign
  send. This can read slightly high (e.g. if someone replied to a call
  rather than the campaign email) but is a display metric, not something
  that moves data.
- **Add to job**: calls a direct `POST /jobs/{id}/apply` endpoint, inferred
  from this account's name+email+phone apply tool rather than confirmed
  against Loxo's written API reference. If the real path differs, add-to-job
  actions will fail cleanly as per-candidate failures, not silently no-op.
  This is Loxo's own candidate-*application* flow, not a plain pipeline-add
  — it may only accept published jobs, may record the person as a job
  applicant, and **may send the candidate an application-confirmation
  email**. Smoke-test against one real, low-stakes job (and consider
  whether your team wants candidates emailed) before relying on this for
  bulk use. Candidates with no phone on file are sent with an empty phone
  string (only missing *email* excludes a candidate from this action).
- **Filtered-search candidates may be truncated past the first page**, for
  the same reason as the "very large lists/pipelines" limitation below —
  `searchCandidates` doesn't follow Loxo's scroll cursor either. A filtered
  search matching more than one page's worth of candidates will only
  rank-sort and act on the first page.
- **Remove from list**: Loxo's `person_list_items` delete takes the
  membership row's own id, not a (person, list) pair, so this app first
  looks up the membership (one extra Loxo call per person removed) and
  deletes that. The lookup-then-delete shape is unconfirmed against Loxo's
  reference; smoke-test one real removal before team-wide rollout.
- **Rank-tier sort** assumes this account's "Ranking" field
  (`custom_text_1`) holds exactly `A+`/`A`/`B`/`C`/`D` (confirmed live on
  this account). A differently-configured agency would need
  `src/lib/ranking.ts`'s tier map adjusted; any other value sinks to the
  bottom of the sort rather than erroring.

## Local setup

```bash
npm install
npm run dev
```

The app runs at `http://localhost:3000`. Visit `/dashboard`.

## Running tests

```bash
npm test        # runs the full suite once
npm run test:watch   # re-runs on file changes
```

## Getting your Loxo API key into the dashboard

1. Generate a personal API key from your own Loxo account settings.
2. Find your **agency slug** — the part of your Loxo URL right after
   `app.loxo.co/`, e.g. `acme-staffing` in `app.loxo.co/acme-staffing/...`.
3. Open the dashboard (`/dashboard`) in your browser.
4. The first time, you'll see "Loxo API key" and "Agency slug" fields —
   fill both in and click **Connect**.
5. Both are now stored in that browser only. You won't need to re-enter
   them unless you clear your browser's storage, switch devices/browsers,
   or click **Change key**.

If the dashboard ever shows "Your Loxo key was rejected — please
re-enter it," your key has expired or been revoked in Loxo — click
**Change key**, generate a new one, and repeat the steps above.

## Deploying to Vercel

This app needs **no database and no environment secrets** beyond what a
standard Vercel project already provides — there's nothing to provision
beyond the deploy itself.

1. Push this repository to GitHub (or your git host of choice).
2. In Vercel, "Add New Project" → import the repository → accept the
   default Next.js build settings → Deploy.
3. Share the resulting URL with your team **directly, not publicly** (see
   the login-system note above).
4. Each teammate opens the URL and connects their own Loxo key as
   described above.

Future deploys happen automatically on every push to `main`.

## What this app does and doesn't do

**Does:**
- Shows all open Loxo roles with reply rate and pipeline stage counts,
  fetched live on each page load (no caching, so numbers are always
  current).
- Lets you pick one of Loxo's own saved searches/segments (or a
  structured filter on owner/job-status/workflow-stage/exclude-rejected)
  and: move everyone in it to a different pipeline stage, add everyone in
  it to a campaign (in guardrailed batches of 20-100, to respect
  cold-email sending-domain limits), add everyone in it to another job's
  pipeline, add everyone in it to a list, remove everyone in it from a
  list, or audit it for candidates missing an email or phone number.
- "Add to list" never removes a candidate from any list they're already
  on — "remove from list" is always a separate, explicit action.
- Batch actions process candidates in rank-tier order (this account's
  "Ranking" field: A+ highest priority, then A/B/C/D, blank or
  unrecognized values last) before any batch-size cut, so the
  highest-priority candidates are the ones acted on first when a batch is
  smaller than the full list.
- Shows a progress bar and a clear list of any individual failures for
  every bulk action — nothing fails silently.

**Doesn't:**
- Run anything automatically or on a schedule — every action is a click
  you make.
- Build its own filters — group actions work on saved searches/segments
  you've already set up in Loxo itself.
- Replace Loxo as your system of record, or replace the Claude project
  your team uses for candidate ranking.

## Known limitations

- **Very large lists/pipelines may be truncated.** Candidate lists are
  fetched one page at a time; a saved search or job pipeline with several
  hundred candidates may only show/act on the first page's worth until
  this app follows Loxo's pagination cursor fully (not yet implemented).
- **"Add to campaign" shows every campaign**, not just ones already linked
  to the role you're viewing — on this account's data most campaigns
  aren't linked to a specific job, so filtering by role would often leave
  the list empty.
