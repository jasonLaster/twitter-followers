# Jason's followers

A directory of the accounts Jason follows on X and the accounts that follow him, with sourced profiles for oncology and biotech experts.
Next.js 15 (App Router) on Vercel; data in [Convex](https://convex.dev). The browser reads the directory from Convex after sign-in.

**This repo holds code only.** Account lists, seeds and enriched profiles live in Convex and in local working folders, never in git (`data/` and `.env*` are ignored).

## Data (Convex)

| Table | What it holds |
|---|---|
| `accounts` | One row per account: handle, name, bio, avatar, `iFollow`, `followsMe`, list positions, oncology flag |
| `enrichments` | One enriched profile per account (`profile`, in `scripts/enrichment-schema.json`'s shape) plus `review` (hand corrections) |
| `snapshots` | One row per list refresh, for the "Lists from" stamp |

All writes are internal mutations (`convex/accounts.ts`), run from `scripts/import.mjs` through `npx convex run`. The public functions are the `directory` and `profile` queries. Both call `requireOwner` (`convex/owner.ts`), because anyone with the deployment URL can call them.

## Sign-in

The site is private. `middleware.ts` guards the page and Convex checks the same Clerk sign-in. Set `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `NEXT_PUBLIC_CLERK_SIGN_IN_URL` and `PRIVATE_APPS_ALLOWED_EMAILS` in Vercel. Set `CLERK_JWT_ISSUER_DOMAIN` and `PRIVATE_APPS_ALLOWED_EMAILS` in Convex. The Clerk instance needs a JWT template named `convex` with the claims `aud: "convex"`, `email` and `email_verified`.

## Refreshing the lists

1. In a browser signed in to X, open `https://x.com/jasonlaster11/following` (or `/followers`) and run `scripts/collect-accounts.js` in the page.
2. When `window.__accState.done` is true, download `Object.values(window.__acc)` as JSON.
3. `node scripts/import.mjs list following <export.json>` (or `list followers …`). Accounts the run didn't see lose that relationship.

## Enriching profiles

Each profile is written by a fast model from a seed file (the X profile from `api.fxtwitter.com` plus the person's real top posts) and a brief. The rules that matter:

- Every role, affiliation and topic cites a URL the model opened. Facts whose only source is X are shown at Medium at most (`lib/view.ts`).
- Notable posts must come from the seed list or be fetched from fxtwitter, never reconstructed.
- No personal-life details and no guessed conflicts of interest.
- A second model from a different provider cross-checks current roles; disagreements are checked by hand and recorded in a review file.

```sh
node scripts/import.mjs onco <classified.jsonl>
node scripts/import.mjs enrich <profiles-dir> <seeds-dir> [review.json]
```

Add `--prod` to any import to write to the production deployment.

## Develop

```sh
pnpm install
npx convex dev          # creates .env.local with NEXT_PUBLIC_CONVEX_URL
pnpm dev
```

Deploy: `npx convex deploy` for functions, then Vercel with `NEXT_PUBLIC_CONVEX_URL` set to the production deployment's URL.
