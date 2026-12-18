# Phase 1 — Admin API security

## Authorization coverage

All 18 methods on the nine existing admin route files enforce authorization in the handler. Each check uses a Better Auth session with cookie caching disabled. Middleware still handles page access and no longer intercepts admin API requests.

| Route | Methods | Allowed roles |
| --- | --- | --- |
| /api/admin/anime | GET, POST | Developer, SuperAdmin |
| /api/admin/anime/[id] | GET, PATCH, DELETE | Developer, SuperAdmin |
| /api/admin/season | GET, POST | Developer, SuperAdmin |
| /api/admin/season/[id] | GET, PATCH, DELETE | Developer, SuperAdmin |
| /api/admin/episode | POST | Developer, SuperAdmin |
| /api/admin/episode/[id] | GET, PATCH, DELETE | Developer, SuperAdmin |
| /api/admin/episode/bulk | POST | Developer, SuperAdmin |
| /api/admin/subtitle | POST | Developer, SuperAdmin |
| /api/admin/users | GET, PATCH | SuperAdmin |

No PUT methods exist in these routes. Missing sessions receive 401. Disallowed roles, banned accounts and impersonated sessions receive 403. Session service failures receive a generic 503.

Zod validates IDs, query filters and JSON bodies. Writes reject mismatched episode, season and title relationships. Subtitle metadata written through the admin API requires an HTTPS URL on the standard Cloudinary delivery host, res.cloudinary.com. Bulk episode requests accept up to 100 entries. The users API rejects self-demotion and self-suspension, rechecks the actor during the write transaction, and preserves role and suspension audit events. Sensitive reads use private, no-store responses. The built-in Better Auth admin endpoints receive no management grants, so the application's users API owns privileged account operations.

## Verification

| Check | Result |
| --- | --- |
| node --test tests/admin-api.test.mjs | 9 passed. The tests invoke all 18 methods with mocked sessions and persistence across anonymous, User, SEO, Developer and SuperAdmin. They also check denied database access, invalid input and user audit behavior. |
| ESLint on all 16 Phase 1 source and test files | Passed with no findings. |
| tsc --noEmit --incremental false --pretty false | Exit 2. Three baseline errors remain in scripts/seed-admin.ts:47, src/lib/hash.ts:16 and src/app/admin/users/page.tsx:249. Five Better Auth role errors from the baseline were resolved. No new TypeScript diagnostics. |
| Working tree and preservation | Verified the 16 changed source/test files and the hashes of 88 original paths outside the patch, including the logo, Prisma schema and dependency files. |

The tests use mocks. No live session, database, provider or production deployment was tested.

## Remaining issues

- The public home and detail pages still depend on the protected admin catalogue GET. The public API split is outside this phase.
- Existing public download and upload lifecycle findings remain. The admin subtitle URL check applies to new metadata submitted through these handlers.
- The three pre-existing compiler errors and the Prisma migration history drift remain open.
- Next task is Phase 2 planning for additive catalogue publication and slugs, including a migration and backfill review on an isolated database.
