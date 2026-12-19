# MugiSub — Project Memory

> Attach this file to every new coding session/task. The coding agent must update it after completing a task and keep it in the repository root as `memory.md`.

## Project identity
- Product: **MugiSub**
- Live site: https://mugi-sub.vercel.app/
- Repository: https://github.com/mohsin-raza9/MugiSub
- Purpose: a simple, reliable subtitle discovery and download catalogue for Anime, Movies, Dramas, and Series.
- Product boundary: subtitle discovery/download only. Do not add video streaming, torrenting, public subtitle uploads, social/community features, or unrelated platform features.

## User's product and design direction
- Keep the existing MugiSub logo and existing colour scheme; improve the visual system without replacing the brand.
- Current palette sampled from the audited source:
  - `#b1b3b5` — main shell/header background
  - `#bdbfc3` — main panels/sidebar
  - `#cfd1d4` — light raised panel
  - `#34394d` — primary navy
  - `#2e384d` — darker navy section header
  - `#1a2536` — main text
  - `#1f5da1` — link blue
  - `#a11f1f` — red title accent
  - `#3b5998` — sidebar icon blue
  - `#12151f` — dark hover
  - `#2c3e6b` — secondary navy
  - `#999999` — common borders
- Preserve these exact colour values unless the user explicitly approves a palette change. Centralize them as CSS design tokens.
- Design should feel professional, clean, responsive, user-friendly, and subtly anime-inspired, not cluttered or childish.
- Do not redesign the logo, add unrelated visual sections, or introduce unnecessary animation/dependencies.
- Keep scope deliberately small. Prefer reusing current components and patterns where they are sound.

## Verified stack from repository audit
- Next.js 16.2.6, React 19.2.4, TypeScript 5 (strict), Tailwind CSS 4
- Prisma 7.8.0 with PostgreSQL (`pg`, `@prisma/adapter-pg`)
- Better Auth 1.6.12
- Zustand 5.0.14
- Cloudinary helper using Axios
- Resend + React Email
- Lucide React; pnpm; deployed on Vercel
- Kysely is also present in the project; do not remove it without proving it is unused and obtaining a clear need.

## Existing data model (keep and extend additively)
- Auth: `User`, `Session`, `Account`, `Verification`, `Profile`; `Role` enum has `User`, `Developer`, `SEO`, `SuperAdmin`.
- Catalogue: `Anime`, `Season`, `Episode`, `Subtitle`.
- `AnimeType`: TV, Movie, OVA, ONA, Special, Drama.
- `AnimeStatus`: Airing, Finished, Upcoming (this is airing status, not publication status).
- `SubtitleFormat`: SRT, ASS, VTT.
- Also present: `Character`, `AnimeCast`, `Tag`, `AnimeTag`, `CharacterTag`, `Review`, `NewsPost`, `NewsAnime`.
- Keep existing IDs and records. Do not replace the catalogue tables or delete existing models/data.

## Important repository audit findings
1. Admin API handlers under `/api/admin/*` were found to perform database mutations without their own server-side admin guard. The current proxy protects admin pages but does not safely replace authorization inside every API handler.
2. `src/proxy.ts` role names do not align with the Prisma `Role` enum (`Admin` and `Partner` appear in the proxy allow-list but not in the enum; `SEO` exists in the enum).
3. The homepage store uses `/api/admin/anime` for public catalogue data. Public reads must be separated from admin APIs.
4. `/api/anime?category=...` is used by a component but the matching route was absent in the audited source tree.
5. Public search UI is not wired and a `/search` page was absent.
6. Category routes for Anime, Movies, Dramas, and Series were absent.
7. Subtitle download routes lacked sufficient publication/verification checks; download counters could be incremented without proving a successful download.
8. `/api/anime/files` exposed fields such as `fileUrl` and `isVerified` and did not adequately restrict records to approved public content.
9. Cloudinary upload had insufficient server-side validation/signing visible in source. The referenced Cloudinary delete API route was absent; the helper treated some failure cases as success. Replacing a file deleted the old one before the replacement was safely confirmed.
10. Public registration/login UI existed even though the intended MVP requires admin-only accounts.
11. Admin dashboard contained mock/demo records and an add-title flow that did not persist its form data.
12. Homepage included non-core News, login/register and seasonal/community-style areas; several sidebar/navigation links pointed to placeholders.
13. The detail route `/anime/[slug]` used a UUID/ID rather than a true slug and contained placeholder sections and misleading statistic labels.
14. Type/category mapping in the files API did not reliably match the desired four categories.
15. Root metadata still said “Create Next App”; `globals.css` had no centralized design-token system.
16. Footer contained third-party attribution/social content that needs ownership/accuracy review.

## Desired MVP
- Public visitors can browse and search Anime, Movies, Dramas, and Series.
- Visitors can open one consistent title detail page and choose a published subtitle by language, format, season/episode, and version where applicable.
- Visitors can download a published/approved subtitle without a public account.
- Admin-only users can create/edit/unpublish titles, manage seasons/episodes, upload and manage subtitles, and publish/unpublish content.
- Public user accounts, public uploads, reviews/comments, forum/chat, watchlists, streaming, schedules, random discovery, games, creators, AI translation, and external search services are out of scope.

## Architecture and routing direction
- Reuse existing `Anime`, `Season`, `Episode`, and `Subtitle` tables. Prefer additive schema changes over replacing data models.
- Add a distinct four-value media category rather than incorrectly overloading the current airing `AnimeStatus` or silently misclassifying existing `AnimeType` data.
- Likely additive fields to consider: unique `slug`, original/alternative titles, explicit title publication flag, explicit subtitle publication flag, and subtitle version label. Confirm migration/backfill design against the actual schema before implementation.
- Candidate public routes: `/`, `/anime`, `/movies`, `/dramas`, `/series`, `/search?q=...`, `/title/[slug]`, plus `/about`, `/contact`, `/privacy`, `/terms`, `/copyright`.
- Preserve legacy `/anime/[id]` URLs by resolving/redirecting to the canonical slug route when feasible.
- Use one reusable category-list template and one reusable detail template.
- Do not expose unpublished titles, unverified/unpublished subtitles, raw administrative fields, or private storage URLs.

## SEO, AEO, and GEO principles
- Build normal technical SEO first: crawlable server-rendered content, descriptive canonical URLs, accurate titles/descriptions, internal links, breadcrumbs, dynamic sitemap of published URLs, correct robots/noindex policy, useful alt text, performance and mobile usability.
- Make pages genuinely useful and factually grounded. Do not create thin, near-duplicate pages for every keyword, filter, tag, or title variation.
- For answer engines, make important facts easy to extract: clear page purpose, concise direct summaries, descriptive headings, accurate title/season/episode/language/format/version information, helpful FAQs only where real user questions exist, and trustworthy contact/about/copyright information.
- Structured data must describe visible, true content. Use applicable JSON-LD such as Organization/WebSite, BreadcrumbList, CollectionPage/ItemList, and Movie or TVSeries only where the underlying title genuinely fits. Do not fabricate reviews, ratings, dates, author credentials, download counts, or availability.
- No special schema or `llms.txt` file guarantees AI visibility. Do not implement AEO/GEO “hacks”, keyword stuffing, mass AI pages, fake mentions, or unsupported ranking promises.
- Do not claim guaranteed rankings, rich results, or AI citations.

## Safety, security, and delivery rules
- Never print, expose, commit, or request real `.env` secrets, database URLs, Cloudinary API secrets, auth secrets, or email provider keys. Use `.env.example` with placeholder names only.
- Start each task by checking `git status`, current branch, and diff. If uncommitted user work exists, do not overwrite, stash, reset, or discard it; report the blocker.
- Work on a feature branch, not directly on `master`/production. Do not push, merge, deploy, or run production migrations without explicit approval.
- Database changes must be additive, backed up, reviewed, and tested against a non-production database first. Do not drop tables, columns, or records as a shortcut.
- Every admin API mutation must enforce server-side authorization inside the route handler/service; UI hiding and proxy middleware alone are insufficient.
- Validate uploads server-side: size, extension, MIME/content signature where feasible, allowed formats, authenticated uploader, and safe storage handling. Never trust browser validation alone.
- A subtitle download counter should increment only after a successful, eligible download response or another verified completion signal; rate-limit abuse.
- Keep tasks small and bounded. Do not reformat or refactor unrelated files. Do not add dependencies unless necessary and justified.
- After each task run the narrow relevant tests plus typecheck/lint/build when feasible. Report exact commands and pass/fail results; never claim tests passed if they were not run.
- After each completed task update this `memory.md` with completed work, files changed, tests, known issues, and the next single task. Keep the original product direction and constraints intact.

## Current project status at handoff

- Phase 1 admin API hardening is implemented on feature/mugisub-upgrade, based on master at aa1b72e8ac2668a7018a0c0ea2118fe621a06ced. The 31 original Git status entries are present, with Phase 1 changes layered on top. The index is clean.
- All 18 admin API methods make handler-level authorization decisions with fresh Better Auth sessions. Developer and SuperAdmin can manage the catalogue. Only SuperAdmin can use the users API.
- Zod validates request inputs. Role and ban audit events remain wired. New subtitle metadata is limited to HTTPS URLs on the standard Cloudinary delivery host.
- Nine mocked API tests and changed-file ESLint passed. TypeScript has three pre-existing errors in the seed script, Argon2 wrapper and users page. Live authentication and database behavior remain unverified. See reports/phase-1-admin-api-security.md and reports/NEXT-CHAT-HANDOVER.md.
- The public catalogue still calls a protected admin endpoint. Public data separation, publication checks and storage lifecycle changes are deferred.
- The local Phase 0.5 source backup is in the earlier workspace under work/phase-05-backup-20261218.
- Keep master as the base and do upgrade work on feature/mugisub-upgrade. Commit verified changes in logical units. At authorized final delivery, push that branch to the existing repository and open a PR targeting master. Merge requires explicit approval.
- Preserve the existing logo exactly, along with the palette, stack and product scope.
- Next task is Phase 2 planning for additive publication state and canonical slugs, with an isolated migration and backfill review. Phase 2 implementation has not started.

## Task log
- 2026-12-18: Created this memory from the repository audit and approved project direction. No source-code changes made.
- 2026-12-18: Completed Phase 0.5 and preserved all original changes. See reports/phase-0.5.md for checks and backup locations.
- 2026-12-18: Completed Phase 1 admin API hardening. Recorded all 18 protected methods, regression checks and remaining issues in the Phase 1 report.

## Phase 2 database foundation

- Migration: prisma/migrations/20261218090200_catalogue_publication_foundation/migration.sql. Apply after the two auth/profile and audit prerequisites. It preserves existing catalogue IDs, relations, airing status and media types.
- Added MediaCategory (Anime, Movies, Dramas, Series); Anime.slug, category, titleEnglish, titleJapanese and isPublished; Subtitle.isPublished and versionLabel. Both publication flags default to false independently of existing verification and airing status.
- The transaction maps Movie to Movies and Drama to Dramas. Review unresolved titles with SELECT id, title, type FROM "Anime" WHERE "category" IS NULL ORDER BY id; no deployed counts were obtained. Existing titles all receive stored unique slugs with a bounded title stem (or title fallback) and a deterministic suffix ordered by ID. Compatibility writers can still insert NULL slugs until the admin workflow is updated.
- Prisma validate and generate passed on 7.8.0. PGlite passed the full fresh replay and populated upgrade using synthetic duplicate and non-Latin titles, linked season/episode/subtitle rows, a verified subtitle and a legacy insert. Standalone PostgreSQL and deployed data were not tested.
- Next task: verify isolated PostgreSQL rollout, review unclassified titles, then wire admin slug/category assignment and publication-aware reads and downloads. Existing public handlers do not enforce these flags yet.
- Rollback: retain additive columns during application rollback. Verify a backup and restore before deployment; dropping these columns after editors use them would discard catalogue metadata.
- TypeScript exited 1 with the same three baseline diagnostics at scripts/seed-admin.ts:47, src/app/admin/users/page.tsx:249 and src/lib/hash.ts:16. No catalogue type diagnostics.

## Phase 3A — Admin catalogue backend

- Current handoff supersedes the earlier planning notes. Branch feature/mugisub-upgrade. The working tree includes Phase 1, the three prerequisite/catalogue migrations, Phase 2 public visibility work and Phase 3A. The index is empty.
- All 21 catalogue methods use requireAdminRole() for Developer and SuperAdmin. The two users methods still require SuperAdmin. Reused Anime, Season, Episode and Subtitle with the existing Phase 2 fields.
- /api/admin/anime and /api/admin/anime/[id] accept titleEnglish, titleJapanese, category, slug, isPublished, description, imageUrl and existing metadata. Generated slugs survive title changes. Explicit collisions return 409. Publication requires a category. A year alone is stored as January 1 UTC in releaseDate.
- Season and episode CRUD includes GET /api/admin/episode?animeId=…&seasonId=… and atomic bulk creation. Unpublish before deleting titles/subtitles. Linked records block title, season or episode removal.
- /api/admin/subtitle supports GET filters animeId, episodeId, isPublished and POST. /api/admin/subtitle/[id] supports GET, PATCH and DELETE. Use JSON for legacy Cloudinary metadata create or metadata edits. Use multipart with file, animeId or episodeId, language, languageName, versionLabel and optional format/isVerified/isPublished for upload or replacement. UTF-8 SRT, ASS and VTT only, up to 4 MiB. Replacement defaults to unverified and unpublished. Parent publication gates public reads and downloads. Unpublishing a title leaves child publication flags intact.
- New uploads use signed authenticated Cloudinary raw assets. Server configuration names are CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET. Public metadata returns the application download URL. Existing public Cloudinary URLs may still work outside the application. Legacy URL metadata does not revalidate stored file bytes. No automatic deletion of provider objects on replacement, failed database writes or record deletion. Review unused assets separately.
- Verification: 18/18 Node tests passed and focused ESLint passed. Full migration replay and synthetic CRUD, rollback, delete guards, visibility and file round trips passed on disposable PGlite with simulated Cloudinary and sessions. Typecheck failed only at the baseline scripts/seed-admin.ts:47, src/lib/hash.ts:16 and src/app/admin/users/page.tsx:249. Native PostgreSQL, live sessions and Cloudinary remain unverified.
- Next task: verify the signed upload, replacement and download path with non-production Cloudinary and isolated PostgreSQL before Phase 3B integration. No UI integration started.

