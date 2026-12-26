# ISLARYX Supabase Edge API — prototype status

**Status: complete route port prototype, not deployed and not connected to GitHub Pages.**

Entry point: `prototypes/api/index.ts`  
Transactional migration: `migrations/202612260002_api_rpcs.sql`

## HTTP route coverage

The prototype now contains all 21 routes from the existing Node API:

- Authentication/profile: `POST /register`, `POST /login`, `POST /logout`, `GET /me`, `POST /profile`
- Clans/membership: `POST /clans`, `GET /clan`, `POST /join`, `POST /invite`, `POST /accept-invite`, `POST /accept-request`, `POST /expel`, `POST /leave`, `POST /role`
- Evidence/review: `POST /evidence`, `GET /review`, `POST /review`
- Missions/messages/rankings: `POST /missions`, `GET /messages`, `POST /messages`, `GET /rankings`

The route inventory is not the same as verified parity. The existing SQLite test suite has not yet been run against this Edge implementation.

## Database operations

Migration `202612260002_api_rpcs.sql` adds non-destructive PostgreSQL functions for operations that must be atomic:

- Create clan + leader membership + event.
- Accept an invitation or join request + membership + event.
- Expel/leave + event.
- Change role/transfer leadership + event.
- Review evidence + XP/season/reviewer timestamps + event.
- Aggregate rankings in PostgreSQL.
- Reserve and clear login-attempt windows under an advisory transaction lock.

The login-attempt table has RLS enabled and no browser-role privileges. RPC execution is revoked from `PUBLIC`, `anon`, and `authenticated`, then granted to `service_role`.

## Security and compatibility constraints

- The Supabase service-role key is read only from Edge Function environment secrets. Never place it in the repository, frontend, or client-side configuration.
- Bearer tokens are random; only SHA-256 token hashes are stored in `public.sessions`.
- Password hashing retains the existing scrypt parameters (64-byte output and per-user random salt). **Benchmark this on the real Edge runtime before deployment; do not weaken the hash to fit the CPU limit.**
- Login throttling uses a database-backed 15-minute window, with a transaction lock to serialize attempts for a key.
- Compound writes use SQL functions so partial updates are not exposed across separate HTTP calls.
- CORS defaults to `null`; set the exact production origin in the Edge secret/config before use. Do not use a wildcard for credentialed application traffic.
- IDs are accepted only as positive safe JavaScript integers. If the project ever approaches the safe-integer range, change the API representation to decimal strings before then.

## Required verification before deployment

1. Apply migration `202612260002_api_rpcs.sql` in the Supabase SQL Editor only after reviewing it and confirming the nine-table base migration is present.
2. Validate the SQL migration in a staging project/database and test every RPC, including rollback behavior when a step fails.
3. Add automated route parity tests for all 21 endpoints using disposable test accounts/data. Cover permissions, invalid inputs, duplicate evidence, reviewer conflicts, expired sessions, and login throttling.
4. Test concurrent registration, join/accept, role changes, evidence review, and login attempts.
5. Fix any differences in HTTP status codes, error messages, ordering, and returned JSON shapes.
6. Benchmark scrypt registration/login CPU time in Supabase Edge. If it exceeds the Free CPU budget, stop and reassess architecture; do not reduce password security.
7. Verify exact CORS behavior, request-size limits, rate limits, and Free-plan billing controls.
8. Verify backup/export and restore procedures.

## Safety boundary

This is still an isolated prototype. Do not move it to a deployable `functions/api` directory, deploy it, configure secrets, change `islarix/index.html`, alter DNS, or merge the branch until all verification items pass. The original `server-source/server.mjs` and its tests remain untouched. No Supabase migration has been run by this commit.
