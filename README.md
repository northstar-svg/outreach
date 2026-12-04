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

Each person's Loxo API key lives only in their own browser (local
storage). It's sent with each request to this app's own API routes, which
use it to call Loxo directly and never store or log it server-side.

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
2. Open the dashboard (`/dashboard`) in your browser.
3. The first time, you'll see a "Loxo API key" field — paste your key in
   and click **Connect**.
4. Your key is now stored in that browser only. You won't need to re-enter
   it unless you clear your browser's storage or switch devices/browsers.

If the dashboard ever shows "Your Loxo key was rejected — please
re-enter it," your key has expired or been revoked in Loxo — generate a
new one and repeat the steps above.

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
- Lets you pick one of Loxo's own saved searches/segments and: move
  everyone in it to a different pipeline stage, add everyone in it to a
  campaign (in guardrailed batches of 20-100, to respect cold-email
  sending-domain limits), or audit it for candidates missing an email or
  phone number.
- Shows a progress bar and a clear list of any individual failures for
  every bulk action — nothing fails silently.

**Doesn't:**
- Run anything automatically or on a schedule — every action is a click
  you make.
- Build its own filters — group actions work on saved searches/segments
  you've already set up in Loxo itself.
- Replace Loxo as your system of record, or replace the Claude project
  your team uses for candidate ranking.
