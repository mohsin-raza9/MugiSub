# Neon media cleanup scheduling

Vercel invokes `GET /api/cron/media-cleanup` daily at 03:00 UTC, as configured in `vercel.json`. The endpoint first retires expired unattached `MediaUploadIntent` rows and removes any orphan Neon object, then processes due `MediaObjectCleanup` jobs. Both worker paths keep their database claim/lease behavior, retry scheduling, and shared object advisory lock. The endpoint returns aggregate counts only.

## Required Vercel environment variable

Configure `CRON_SECRET` in the Vercel project environment used by the scheduled deployment. Generate a random secret with at least 16 characters; use letters and numbers so it is safe in an HTTP header. Keep it server-side and do not add it to `.env`, source control, or client configuration. Vercel sends it as `Authorization: Bearer <CRON_SECRET>`. Requests with a missing, short, or incorrect secret receive `401`.

Add the variable in Vercel Project Settings → Environment Variables, then redeploy so the cron function receives it. Cron Jobs run against production deployments; preview deployments do not run this configured production cron. Hobby projects invoke daily schedules within the scheduled hour; plans supporting minute-level schedules can change the expression after confirming their plan's limits.

## Operational notes

Vercel schedule delivery is best effort and does not automatically retry a failed invocation. Failed records retain their retry metadata and will be picked up by the next scheduled run. Monitor function failures and use the authenticated endpoint for a controlled rerun when needed. Do not invoke it with an untrusted or production database configuration.
