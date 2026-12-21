# Private Strava integration — implementation handoff

**Status: prepared and locally tested; not deployed or connected.** Existing training PWA stays unchanged. This is a single-owner, read-only integration. Do not publish actual workouts, authorization material, or health data in the public repository.

## Architecture

Cloudflare Access (exact owner email) → Worker (signed JWT and audience verification) → Strava OAuth and activities API. D1 stores only authentication state, not the analytics dataset. All endpoints require a valid owner JWT. The Worker rejects requests on origins other than the configured OAuth origin, does not permit cross-origin access, and returns no-store responses. The private dashboard lives on the Worker so it does not depend on cross-site cookies from the public Pages app. Credential storage is separate from future analytics storage. Tokens are stored as private D1 row values; restrict database access and never export this database into a dataset or backup shared outside the private account.

Endpoints:
- `/`: private connection status and export link.
- `/oauth/start`: begin OAuth with random state and a short-lived secure cookie.
- `/oauth/callback`: verify state and requested scopes, exchange code and store tokens server-side.
- `/api/activities?page=1&per_page=100&download=1`: export Run, TrailRun and VirtualRun summaries using only `id`, `sport_type`, `start_date`, `distance` (meters) and `moving_time` (seconds), preserving missing fields. No route, coordinates, heart rate, notes or athlete names. Pagination defaults to 100 upstream activities per page, maximum 200. Follow `next_page` until null (empty upstream page or 1,000-page guard); a short page or a page with no runs is not the end.

## Release checklist (development agent, not a learning assignment)

1. Verify the existing Worker account and deployed status; retain its previous deployed version for rollback. Use the existing `health-fitness-api` Worker, no new paid resources. Enable Cloudflare Access on its production workers.dev URL and restrict the policy to the owner's exact email. No bypass or broad allow rules; disable version preview URLs. Obtain the Access team domain (hostname only) and application AUD tag.
2. Create a private D1 database `health-fitness-auth` on the existing account, apply `migrations/0001_auth.sql`, bind as `AUTH_DB`. Use the existing Wrangler workflow or dashboard. If using Wrangler, copy `wrangler.example.toml` to ignored `wrangler.toml`, fill only the verified database ID, run `npx wrangler d1 migrations apply health-fitness-auth --remote` from this folder after selecting the correct account. Preserve existing environment variables/secrets with `keep_vars = true` and verify before deploying. No secret values in Git, screenshots, commands, or chat.
3. Verify or configure Cloudflare variables (real values only in the authorized account): `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET` as a secret, `STRAVA_REDIRECT_URI` (exact HTTPS Worker origin plus `/oauth/callback`), `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`, `OWNER_EMAIL`, optional `STRAVA_ATHLETE_ID` (recommended if athlete ID confirmed). Confirm Strava callback domain matches the hostname.
4. Deploy Worker code with the verified binding and settings. Verify anonymous traffic cannot access the app or activities; check preview routes are unavailable and incorrect identity is denied. Confirm the authenticated status page loads and no credentials appear in responses. If deployment or security checks fail, do not connect. Restore previous safe status version as appropriate.
5. Owner signs in and authorizes Strava `read,activity:read`. This first release excludes Only Me activities. Do not change their visibility; request broader read consent only if the owner wants to include them. No activity-write permissions. The callback handles the token exchange. Validate read-only access and first activity export; test refresh after expiration and revocation/reconnect handling. Account authorization is the owner's only essential user interaction; the development agent handles the other steps when account access is available.
6. Place approved exports only within the private project data folder, never in Git. Do not export the authentication database. Keep private data separate from synthetic public portfolio examples. Do not add a public health dashboard.

**Local check:** `node --test worker.test.mjs` (Node 22+). Unit tests verify signed JWT failure conditions, OAuth start and invalid state, field selection, and paginated activity export with mocked Strava and D1. Live Cloudflare/Strava behavior and real token refresh/storage remain unverified until deployment.

Official references: https://developers.strava.com/docs/authentication/ ; https://developers.strava.com/docs/reference/ ; https://developers.cloudflare.com/workers/configuration/routing/workers-dev/ ; https://developers.cloudflare.com/d1/reference/migrations/ .
