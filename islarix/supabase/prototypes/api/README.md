# ISLARYX Supabase Edge API — prototype status

**Status: isolated prototype only. Not deployed. Not connected to GitHub Pages.**

Entry point: `prototypes/api/index.ts`

## Implemented in this first slice

- `POST /register`
- `POST /login`
- `POST /logout`
- `GET /me`
- `POST /profile`

It uses the Supabase server client with the service-role key read only from Edge Function environment secrets. Session tokens are random bearer tokens; only their SHA-256 hashes are stored in `public.sessions`. Password hashing retains the existing scrypt parameters (64-byte output and per-user random salt).

## Not implemented yet

The following existing API routes remain out of scope for this slice and must be ported and regression-tested before any frontend cutover:

- `POST /clans`, `GET /clan`
- `POST /join`, `POST /invite`, `POST /accept-invite`, `POST /accept-request`
- `POST /expel`, `POST /leave`, `POST /role`
- `POST /evidence`, `GET /review`, `POST /review`
- `POST /missions`
- `GET /messages`, `POST /messages`
- `GET /rankings`

Compound operations must be implemented as PostgreSQL transactions/RPCs, not a sequence of independent client calls.

## Deployment blockers

1. Add parity tests for every implemented route and preserve the existing Node test suite.
2. Implement durable, distributed login rate limiting before production use. The current prototype does not yet provide the original in-memory rate-limit behavior.
3. Benchmark scrypt CPU time in the actual Supabase Edge runtime. Do not weaken password hashing to satisfy a runtime limit.
4. Add explicit production CORS origin configuration and test preflight behavior.
5. Add the remaining routes, authorization checks, concurrency tests, and transaction-failure tests.
6. Verify all Supabase secrets are configured only in the Supabase project. Never commit them or expose the service-role key to the browser.
7. Confirm Free-plan deployment limits in the Dashboard. Do not add billing, a card, or a paid plan.

## Safety boundary

Do not move this file into the deployable `functions/api` directory, deploy it, change `islarix/index.html`, change DNS, or merge this branch until the full acceptance checklist passes. The original SQLite server and its tests remain untouched.
