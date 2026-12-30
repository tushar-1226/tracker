# track.

A fast, private tracker for habits, money, gym, learning, books, notes, journal and a Vedic horoscope,
with a progress engine (XP, levels, streaks, achievements) on top. Styled in **Neo-Brutalist Pop**
(**Acid Cream**, **Midnight Pop**, **Cocoa Pop**) with invite-only multi-user accounts and shared workspaces.
See [PLAN.md](PLAN.md) for the design, data model and roadmap.

## Setup

```bash
pnpm install
cp .env.example .env.local      # then set SESSION_SECRET (openssl rand -base64 32)
pnpm db:migrate                 # creates the tables in the Postgres database from DATABASE_URL
pnpm dev
```

You need a Postgres database. Locally, `createdb track` and use `DATABASE_URL=postgres://localhost:5432/track`,
or point `DATABASE_URL` at a free [Neon](https://neon.tech) database (use a separate Neon branch from production).

Open http://localhost:3000. With no account yet, the login page creates the owner account. In development any email
works; set `OWNER_EMAIL` to restrict it, as production requires (see *Accounts and security*).

## Scripts

| Script | What it does |
|---|---|
| `pnpm dev` | Start the dev server |
| `pnpm build` / `pnpm start` | Production build / serve |
| `pnpm test` | Run the tests (Vitest) |
| `pnpm typecheck` / `pnpm lint` | Type and lint checks |
| `pnpm db:generate` | Generate a migration after editing `src/db/schema` |
| `pnpm db:migrate` | Apply migrations (`scripts/migrate.mjs`) |
| `pnpm db:studio` | Browse the database |

## Tests

`pnpm test` needs no database or environment: tests that touch Postgres run the real migrations against an
in-process Postgres ([PGlite](https://pglite.dev)). Tests sit next to the code they cover (`*.test.ts`); the
database ones are `*.integration.test.ts` plus `src/server/actions/auth.test.ts` and `src/lib/auth/dal.test.ts`.
`src/server/scoped-writes.test.ts` fails if an update or delete on a per-user table doesn't filter on `userId`.

## Stack

Next.js 16 (App Router, React 19, server actions) · Tailwind v4 · Radix primitives · Drizzle + Postgres (Neon on Vercel) ·
jose sessions + bcrypt · Zod · Motion · Lenis · cmdk · Tiptap · web-push · Swiss Ephemeris (`sweph`) for the horoscope.
Charts are hand-written SVG (`src/components/charts`).

## Accounts and security

- **Invite-only multi-user & workspaces.** The first account created becomes the `owner` (in production, initial
  sign-up is refused unless `OWNER_EMAIL` is set, and only that email can claim it). Additional users can join
  only via owner/admin-issued invite links (`/login?invite=…`). Users can create or join shared workspaces
  (households/teams) to collaborate on habits, budgets, transactions (with split balances), and goals while
  keeping private data isolated per user. The owner can also issue 24-hour one-time password reset links in Settings.
- **Login throttling.** Wrong passwords are counted in Postgres (`login_failures`). After 10 failures from one IP,
  or 30 for one email from anywhere, within 15 minutes, logins are refused until the window passes, even with the
  right password. Devices already signed in are unaffected. The IP comes from `X-Forwarded-For`, which Vercel sets;
  self-hosted without a reverse proxy, a client can fake it, and only the per-email limit applies.
- **Sessions.** A signed cookie, valid for 30 days. `src/proxy.ts` only checks the signature, to redirect quickly;
  pages, server actions and API routes also check it against the database (`src/lib/auth/dal.ts`).
- **Password change signs out other devices.** Each session cookie carries the user's `session_version`; changing the
  password bumps it, so every other cookie stops working on its next request, while the device that changed it stays signed in.
- **Per-user & per-workspace data.** Every query and write filters on `userId` or verified `workspaceId`, including
  writes that follow an ownership check (enforced by `src/server/scoped-writes.test.ts`).

## Your data: export and import

Settings → *Your data* downloads everything as one JSON file, and imports such a file, replacing all current data.
An import is checked before anything is deleted (`src/server/export-format.ts`): at most 50 MB, every row against
its table's schema (types, allowed values, dates, JSON shapes) and settings, and every reference between rows must
point at a row in the same file. A bad file is refused with a list of what's wrong. On Vercel, request bodies are
capped at 4.5 MB, so larger exports can only be imported on a self-hosted server.

## Horoscope

The Vedic horoscope uses the Swiss Ephemeris through the `sweph` native addon (built during `pnpm install`;
allowed in `pnpm-workspace.yaml`). The ephemeris files live in `/ephe` and are bundled with the server build.
The Swiss Ephemeris is licensed under the AGPL (or a commercial licence from Astrodienst). If people other than
you can use your deployment, check what the AGPL requires of you first.

## Mobile app & notifications

Track is an installable PWA built for phones and tablets.

- **Install:** open Settings → "Install the app". Android/desktop get an install button;
  on iPhone/iPad use Safari → Share → *Add to Home Screen* (needed for notifications on iOS 16.4+).
- **Offline:** pages you've opened before still load offline. Habit check-ins and new transactions made offline are
  queued and sent when you're back online.
- **Notifications:** Settings → Notifications → *Turn on* (once per device), then add reminders
  there or on any habit's page. Reminders fire at your local time and are skipped when the
  thing is already done. Tapping one opens the right screen (only ever a page of the app);
  habit reminders have a *Mark done* button on Android.

### Requirements

- `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` in `.env.local`
  (generate with `npx web-push generate-vapid-keys`). Restart the server after changing them.
- **HTTPS.** Service workers and push only work on `https://` or `localhost`. To try it on your
  phone during development, expose the dev server through a tunnel, e.g.
  `npx cloudflared tunnel --url http://localhost:3000`, and open the https URL on the phone.

### Scheduling

- `next start` / `next dev` run the reminder scheduler in-process every minute (`src/instrumentation.ts`).
- On serverless hosts (e.g. Vercel), call `GET /api/cron/reminders` every minute with
  `Authorization: Bearer $CRON_SECRET` from any cron service. Set `DISABLE_REMINDER_SCHEDULER=1`
  to turn the in-process scheduler off.

## Deploying to Vercel

Track uses the native `sweph` addon for horoscope calculations. Set the Vercel
project's Node.js version to **24.x** (Project Settings → Build and Deployment →
Node.js Version). The `engines.node` entry in `package.json` also pins new
deployments to that runtime. Keep the function runtime on Node.js, not Edge.

1. In the Vercel project: **Storage → Create Database → Neon (Postgres)** and connect it to the project.
   That adds `DATABASE_URL` for you. The build (`vercel-build`) runs `scripts/migrate.mjs` before `next build`,
   so tables are created and updated automatically on every deploy. It prefers Neon's unpooled URL when present.
2. In the project settings add `SESSION_SECRET`, `OWNER_EMAIL` (needed to create the account),
   `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `CRON_SECRET` and `DISABLE_REMINDER_SCHEDULER=1`.
3. Point an external cron service at `/api/cron/reminders` every minute (see *Scheduling*); Vercel's free cron runs at most once a day.
