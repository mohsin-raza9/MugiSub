# MugiSub

MugiSub is an anime catalog and subtitle library. Browse anime by season or popularity, open a title to see its seasons and episodes, and download available subtitles by language.

## Features

- Browse current-season, latest, popular, and trending anime.
- Download SRT, ASS, and VTT subtitles for movies and episodes.
- Register and sign in with email and password. Verification and password reset emails are sent through Resend.
- Manage anime, seasons, episodes, and subtitle uploads from the admin panel.

## Local development

Use Node.js 24 LTS, pnpm, a PostgreSQL database, and a Resend API key. Set up a Cloudinary account if you plan to test uploads.

```bash
git clone https://github.com/mohsin-raza9/MugiSub.git
cd MugiSub
pnpm install
```

Create a `.env` file in the project root so both Next.js and the Prisma CLI can load it. Replace the placeholders with your local settings.

```dotenv
DATABASE_URL=postgresql://USER:PASSWORD@localhost:5432/mugisub
BETTER_AUTH_URL=http://localhost:3000
BETTER_AUTH_SECRET=replace-with-a-random-secret
NEXT_PUBLIC_APP_URL=http://localhost:3000
RESEND_API_KEY=replace-with-your-resend-api-key
# EMAIL_FROM=account@your-verified-domain.example
# NEXT_PUBLIC_CLOUDINARY_URL=https://api.cloudinary.com/v1_1/YOUR_CLOUD_NAME/auto/upload
```

- Generate `BETTER_AUTH_SECRET` with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"`.
- Set `EMAIL_FROM` to a sender on your verified Resend domain. The app defaults to `onboarding@resend.dev` when this variable is unset.
- For uploads, set `NEXT_PUBLIC_CLOUDINARY_URL` to your Cloudinary upload endpoint and configure an unsigned upload preset named `MUGISUB`.

Apply the checked-in migrations, generate the Prisma client, and start the development server.

```bash
pnpm exec prisma migrate deploy
pnpm exec prisma generate
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000). On a fresh database, the catalog will be empty until you add titles. The `/admin` panel is available to accounts with a `Developer` or `SuperAdmin` role.

## Commands

| Command | Purpose |
| --- | --- |
| `pnpm dev` | Start the development server. |
| `pnpm lint` | Run ESLint. |
| `pnpm build` | Generate the Prisma client and build the production app. |
| `pnpm start` | Serve the production build. |

## Project layout

- [`src/app/`](src/app) contains Next.js pages and API route handlers.
- [`src/components/`](src/components) contains the catalog, authentication, and admin UI.
- [`src/lib/`](src/lib) contains the Prisma client and Better Auth configuration.
- [`prisma/`](prisma) contains the PostgreSQL schema and migrations.

MugiSub uses Next.js, React, TypeScript, Tailwind CSS, Prisma, PostgreSQL, Better Auth, Resend, and Cloudinary.
