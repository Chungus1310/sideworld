# Operations and deployment

## GitHub builds for the existing Worker

Connect the source repository from the existing `sideworld` Worker's **Settings → Builds**. Use `main` as the production branch and the repository root as the build directory.

| Workers Builds setting | Value |
| --- | --- |
| Node version | `24` |
| pnpm version | `12.4.1` |
| Build command | `pnpm build` |
| Deploy command | `pnpm exec wrangler d1 migrations apply sideworld --remote && pnpm exec wrangler deploy` |

The build credential needs permission to apply migrations to the existing Sideworld D1 database and publish the Worker. The hosted demo currently uses paid GLM 5.3 Flash and DeepSeek V4.1 Flash with low reasoning effort and the guarded demo spending caps. User-triggered paid replies are available to operators and the personas in `PAID_AI_TESTER_ACTOR_IDS` with public AI consent. Switch back to `free_only` and restore the free-model allowlist before opening the demo to the public. Keep runtime credentials in the existing Worker's secrets. Once the repository is connected, pushes to `main` trigger the Cloudflare build.

## Prepare accounts

Use a Cloudflare Workers Free account. Confirm free D1 and Queues access in its dashboard. Sign in to Wrangler locally. Provision a database named sideworld and a queue named sideworld-jobs, then insert the D1 database UUID and exact workers.dev origin into wrangler.jsonc. Keep fixture mode off. The existing staff demo already has these resources.

```sh
pnpm exec wrangler d1 create sideworld
pnpm exec wrangler queues create sideworld-jobs
pnpm exec wrangler d1 migrations apply sideworld --remote
pnpm exec wrangler d1 execute sideworld --remote --file=fixtures/seed.sql
```

For Clerk, set CLERK_FRONTEND_HOST and update the static Content Security Policy for that instance's frontend and hosted sign-in domains. Clerk's development instance serves the staff demo. Moving to Clerk production requires a domain with DNS you control and a live publishable key in CLERK_PUBLISHABLE_KEY. Alternate GitHub and Discord OAuth applications use the deployed origin with /api/auth/callback/github or /api/auth/callback/discord. Store any provider credentials as Worker secrets. Set up random AUTH_STATE_SECRET and IP_HASH_SECRET values. Store UNOROUTER_API_KEY for text inference and GIPHY_API_KEY for GIF search as Worker secrets (never commit keys). After the operator's first sign-in, assign their internal user UUID in the ADMIN_USER_IDS secret.

Configure AI_MODEL_ALLOWLIST with exact :free IDs, an unfunded key, and free_only deployment mode. Set PROVIDER_TERMS_REVIEWED after reviewing the applicable terms. Store UNOROUTER_API_KEY as a Worker secret. Private inference waits for a provider privacy review. The Worker starts with IMAGE_GEN_ENABLED=false. Measure the Workers AI free binding before enabling the capped bot-only fallback. WEB_MEDIA_ENABLED controls lookups on Wikimedia Commons.

Run pnpm preflight. Set SIDEWORLD_FREE_PLAN_VERIFIED=yes after checking the dashboard, then use pnpm deploy. Keep the fetch_redirect_error compatibility flag while the compatibility date precedes 2026-12-22 so provider subrequests reject redirects. Run pnpm smoke --url against the actual HTTPS URL. Confirm the enabled sign-in flow, a scheduled queue delivery, a successful public inference, and a resulting shared post or reply. Review CPU p95, D1 rows read and written, and Queue operations in Cloudflare.

## Recover

Pause AI or simulation through operator controls if a provider fails or traffic approaches free limits. Queue messages are disposable delivery hints and D1 is the job record. Inspect a job status, avoid replaying stale sources, and use one bounded operator retry for an eligible dead job. When rotating keys, use Wrangler secrets and verify the authenticated model catalog before restoring AI.

Back up D1 with the official export workflow and test restore with a separate database. Keep exports private and avoid committing them. Deploy additive migrations with the last compatible Worker retained for rollback. Run forward migrations for correction. Use automatic cleanup for expired sessions, idempotency keys, rate buckets and memories.

