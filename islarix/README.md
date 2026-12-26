# ISLARYX

ISLARYX is published as a sub-site of the Pages repository:

- Website: `/islarix/`
- Frontend: `islarix/index.html`
- Authentication: Supabase Auth (email + password; operator alias is stored as profile metadata)
- Backend API: Supabase Edge Function `islaryx-api`
- Database: Supabase project `islaryx-production`

## Connected features

The Clan Command panel now uses the Supabase-backed API for:

- Account registration and sign-in through Supabase Auth
- Operator profile, XP and level
- Clan creation and clan directory
- Join requests and invitation acceptance
- Evidence submission and review queue
- Clan missions, messages and global rankings

The browser sends the signed-in user's access token to the Edge Function. Database tables have Row Level Security enabled and direct access from the public client is revoked; privileged database operations are performed by the Edge Function.

## Deployment

GitHub Pages publishes the `islarix/` directory at `/islarix/`. The repository's main Pages workflow runs on pushes and preserves the other site folders.

## Legacy backend source

`server-source/` contains the previous Node.js + SQLite prototype and its regression tests. GitHub Pages does not run Node.js. The live clan backend is the Supabase Edge Function, not the legacy SQLite server.

Do not commit service-role keys, database passwords, or user data to this repository.
