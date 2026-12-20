# Track — Personal Life Tracker

A minimal, softly coloured, animation-rich personal dashboard for tracking daily life:
habits, budget & money, gym, learning, books, notes, journal — with a progress
engine (streaks, XP, levels, achievements) that shows *real* progress over time.

---

## 1. Goals

- **One place for daily life** — log anything in under 10 seconds.
- **Show real progress** — trends, streaks, personal records, achievements, not just checkboxes.
- **Beautiful & calm** — warm neutral themes with one muted tint per section, smooth scroll, subtle motion.
- **Fast & private** — your data in your own database; works great on desktop and phone.

---

## 2. Tech Stack

| Layer | Choice | Why |
|---|---|---|
| Framework | **Next.js 16 (App Router)**, React 19, TypeScript, Server Components | Server actions for mutations, fast pages |
| Package manager | **pnpm** | |
| Styling | **Tailwind CSS v4** + CSS variables | Theme and section-tint tokens in `globals.css` |
| Components | Own components in `src/components/ui` on **Radix** primitives (`radix-ui`) | Accessible dialogs, menus; styled to the design system |
| Theme | Small built-in provider (`src/components/theme.tsx`) + inline `<head>` script | Paper / Charcoal / Cocoa, no flash |
| Smooth scroll | **Lenis** (`lenis/react`), stepped at most 60 times a second | Smooth wheel scrolling on desktop |
| Animation | **Motion** (`motion/react`) | Page transitions, layout animations, number tickers |
| Database | **Postgres** (local, or **Neon** on Vercel) via `pg` | Works on serverless functions; free hosted tier |
| ORM | **Drizzle ORM** + drizzle-kit migrations | Type-safe, lightweight |
| Auth | **jose** session cookie + bcrypt, following the Next.js 16 auth guide (single owner account) | No extra dependency |
| Validation | **Zod** (`src/lib/validators`), forms via `useActionState` | Shared schemas for actions and imports |
| Charts | Hand-written SVG (`src/components/charts`) | Rings, heatmaps, line/column charts; each with a table view |
| Dates | Own helpers (`src/lib/dates.ts`) on `YYYY-MM-DD` strings | Streak math without time zone drift |
| Rich notes | **Tiptap** | Notes |
| Command palette | **cmdk** | `⌘K` search and quick actions |
| Push | **web-push** (VAPID) + service worker | Reminders |
| Horoscope | **Swiss Ephemeris** (`sweph`, native addon) | Planet positions |
| Testing | **Vitest** + **PGlite** (in-process Postgres for integration tests) | Streak/XP math and queries must be correct |
| Deploy | **Vercel** + Neon Postgres | Free, simple |

Dropped from the original plan: Recharts (custom SVG instead), shadcn/ui CLI, react-hook-form, Zustand, date-fns
(one leftover use in the greeting), and the custom cursor (removed). Playwright is not set up yet (see Phase 7).

---

## 3. Design System

### Style — soft & fluid (current)
- No borders: large rounded surfaces (`rounded-3xl`) on a soft grey canvas, separated by gentle shadows.
- Pill controls everywhere (buttons, chips, selects, steppers, switches, segmented controls); inputs sit on a subtle fill.
- Sentence-case titles, quiet 13px labels; dialogs are bottom sheets on phones and floating panels on larger screens.
- (Superseded: the earlier "bold editorial" style with square corners and uppercase labels.)

### Colors — warm neutrals + muted section tints (current)
- Themes: **Paper** (warm off-white, id `white`), **Charcoal** (`dark`), **Cocoa** (`brown`); tokens in `globals.css`.
- One earthy tint per section: accent ink-indigo (home), sage (habits), moss (money), terracotta (gym),
  dusty blue (learning), ochre (books), plum (notes/journal), twilight (horoscope).
- `<SectionScope>` sets `data-section` from the route; `--tint` is a registered `@property`, so the UI cross-fades on navigation.
  Use `text-tint`, `bg-tint`, `bg-tint-soft`, `text-tint-ink`, `bg-tint-gradient`, `icon-chip`, `tint-glow`, or `tint-<module>` to override locally.
- Charts, rings, heatmaps, badges, checks and progress bars read `--tint`; primary buttons stay ink.
- (Superseded: strictly grayscale, data emphasis by opacity only.)

### Typography
- **Geist Sans** for UI, **Geist Mono** for numbers/stats (tabular figures).
- Big, confident numbers on dashboards (e.g. `48px` mono for streaks / net worth).
- Scale: 12 / 14 / 16 / 20 / 28 / 40 / 64.

### Layout
- No sidebar: a top bar (wordmark, search, theme, avatar with level ring) plus a **floating dock** at the bottom on every
  screen size — Home, Habits, Money, Gym, Horoscope and "More", which opens a sheet with every section.
- Generous whitespace, borderless `rounded-3xl` cards with soft shadows.
- Bento-grid dashboard.

### Motion principles
- **Lenis** smooth scroll only with a fine pointer (mouse/trackpad) and without reduced motion; touch devices
  scroll natively. Lenis is stepped at most 60 times a second.
- Page transitions: fade + 8px slide-up, 350ms, `ease-[0.22,1,0.36,1]` (`src/app/(app)/template.tsx`).
- Lists: staggered reveal on enter.
- Numbers: count-up tickers when stats come into view.
- Habit check: scale + stroke-draw checkmark.
- Respect `prefers-reduced-motion` → no Lenis, no large transitions.

### Custom cursor — removed
- The dot + ring cursor was removed (commit `b50ce9f`); the system cursor is used everywhere.
  `Magnetic` hover on primary buttons remains.

---

## 4. Modules (Features)

### 4.1 Dashboard (`/`)
- Greeting + date + **Life Score** (0–100, today) and current **Level/XP bar**.
- Today's habits (one-tap check), today's spend vs daily budget, workout today?, reading progress, learning minutes.
- Weekly overview chart, active streaks, recent achievements, "On this day" journal memory.
- Quick actions through `⌘K` (command palette). *A separate `+` quick-add button was not built.*

### 4.2 Habits (`/habits`)
- Habit types: **check** (did it), **count** (8 glasses water), **duration** (30 min meditation), **negative/quit** (no sugar — counts days clean).
- Frequency: daily, specific weekdays, X times per week.
- GitHub-style **contribution heatmap** per habit + combined.
- Current streak, best streak, completion rate (7d/30d/all), "streak freeze" tokens earned by consistency.
- Reorder via drag-and-drop, archive habits.

### 4.3 Money (`/money`) — accounts & net worth
- Accounts: cash, bank, card, savings, investments, loans.
- Transactions: income / expense / transfer, category, note, date. Amounts stored in paise (integers). *Tags not built.*
- Recurring transactions (salary, rent, subscriptions) auto-generated.
- **Net worth over time** chart, monthly income vs expense, savings rate.
- Subscriptions view (what you pay monthly/yearly).
- Currency setting (₹ default, configurable).

### 4.4 Budget (`/budget`)
- Monthly budget per category with progress bars (outline → filled → hatched when over).
- Daily safe-to-spend number = (remaining budget ÷ days left).
- Savings goals (e.g. "New laptop ₹80k") with progress and ETA based on your saving pace.
- Month-over-month comparison.

### 4.5 Gym / Fitness (`/gym`)
- Exercise library (name, muscle group, type: strength/cardio/bodyweight).
- **Workout logger**: sets × reps × weight, rest timer, notes; templates (Push / Pull / Legs).
- **Personal records** auto-detected (heaviest, most reps, estimated 1RM via Epley).
- Progress charts per exercise (est. 1RM over time), weekly volume per muscle group.
- Body metrics: weight, body fat %, waist. *Progress photos not built.*
- Workout heatmap & weekly frequency.

### 4.6 Learning (`/learning`)
- Topics/skills (e.g. "Rust", "System Design", "Guitar") with target hours.
- Log study sessions (duration, what you learned, resource link) — includes a **focus timer** (Pomodoro).
- Resources list (courses, videos, articles) with status.
- "TIL" (Today I Learned) quick entries.
- Hours per skill chart, learning streak, skill level milestones (10h, 50h, 100h…).

### 4.7 Books (`/books`)
- Library: want to read / reading / finished / abandoned.
- Search & auto-fill metadata from **Open Library API** (title, author, cover — covers rendered grayscale).
- Log pages read per day → reading speed, ETA to finish.
- Rating, review, highlights & quotes.
- Yearly reading goal (e.g. 24 books) with pace indicator.

### 4.8 Notes (`/notes`)
- Tiptap editor, markdown shortcuts, tags, pin, search (full-text).
- *Linking notes to books, skills or workouts: not built.*

### 4.9 Journal / Daily Log (`/journal`)
- One entry per day: mood (1–5), energy, sleep hours, gratitude, free text.
- Mood/sleep trends and correlation hints ("You sleep 1.2h more on gym days").

### 4.10 Goals (`/goals`)
- Long-term goals with milestones; can be linked to metrics (e.g. "Bench 100kg" auto-tracks from gym PRs, "Save ₹1L" from savings goal, "Read 24 books" from books).

### 4.11 Achievements & Progress (`/progress`)
- See section 5. Trophy case, level history, yearly "Wrapped"-style review.

### 4.12 Settings (`/settings`)
- Theme, currency, week start day, units (kg/lb), workout/learning/reading targets, name and password,
  data **export/import (JSON)**. Reminders and notifications. *CSV export not built.*

---

## 5. Progress Engine (the "real progress" part)

### XP & Levels
Every meaningful action awards XP, recorded once per source in `xp_events` (so undoing an action revokes it):

| Action | XP |
|---|---|
| Complete habit | 10 |
| Full day of habits (all done) | +25 bonus |
| Log workout | 30 (+20 if it has a PR) |
| Study | 15 per 25 min |
| Finish a book | 100 |
| Journal entry | 10 |
| Stay under daily budget | 10 |
| Stay under monthly budget | 150 |
| Achievement tier (bronze / silver / gold) | 25 / 50 / 100 |
| Complete a goal | 200 |

- Level curve: `xpForLevel(n) = 100 * n^1.5` → early levels fast, later levels meaningful (`src/lib/progress/levels.ts`).
- Each module also has its own level (Fitness, Reading, …), from the XP its sources earned (`src/lib/progress/modules.ts`).

### Life Score (daily, 0–100)
Weighted average of today's completion across enabled modules (habits %, budget adherence, workout done/rest day planned, learning minutes vs target, journal written). Shown as a ring + 30-day trend line.

### Streaks
- Per habit, per module (gym weekly streak = hit X workouts/week), and global "showed up" streak.
- Streak freezes: earn 1 per 7-day streak, auto-applied on a missed day.

### Achievements (examples)
- **Habits:** First Step (1st check), Week Warrior (7-day streak), Unbreakable (100-day streak), Perfect Month.
- **Gym:** First Rep, 50 Workouts, Plate Club (bench 60kg), Iron Year (150 workouts in a year), New PR ×10.
- **Money:** In the Green (first month saved >0), Saver 20% (savings rate), Budget Master (3 months on budget), Net worth milestones.
- **Learning:** 10 / 100 / 1000 hours, Polymath (5 skills >10h).
- **Books:** Bookworm (first finish), 12 in a year, 10,000 pages.
- **Meta:** Level 10/25/50, 365 days logged.
- 17 achievements, each tiered bronze / silver / gold, defined declaratively in `src/lib/progress/achievements.ts`.
- Evaluated in the per-request progress snapshot (`src/server/progress.ts`), which the app layout syncs after every
  mutation: newly reached tiers are recorded and award XP once.

### Insights
- Weekly summary card (every Monday): best day, total spend, workouts, hours learned, streaks kept/lost.
- Simple correlations across modules (mood vs sleep vs gym vs spend).
- Year in Review page (`/progress/2026`).

---

## 6. Data Model

31 tables in `src/db/schema` (one file per module). Every per-user table has a `user_id` (cascade on user delete),
and every query and write filters on it. Ids are text UUIDs. Day-level dates are `YYYY-MM-DD` text (no time zone
drift in streaks); money is integer paise. Text "enums" use `text(…, { enum })` with lists in `enums.ts`.

```
users                  id, name, email, password_hash, settings(json), xp, session_version, created_at
login_failures         id, key ("ip:…" | "email:…"), at                        -- login throttling

habits                 id, user_id, name, icon, type(check|count|duration|quit), target, unit,
                       frequency(json), start_date, position, archived_at
habit_logs             id, habit_id, user_id, date, value, note               -- unique(habit_id, date)
xp_events              id, user_id, source, source_key, amount                -- unique(user_id, source, source_key)

accounts               id, user_id, name, type, opening_balance, position, archived_at
categories             id, user_id, name, kind(income|expense), icon, position, archived_at
transactions           id, user_id, type(income|expense|transfer), amount, account_id, to_account_id,
                       category_id, date, note, recurring_id, client_id       -- client_id de-duplicates offline posts
recurring_rules        id, user_id, type, amount, account_id, to_account_id, category_id, note,
                       every(weekly|monthly|yearly), start_date, next_date, active
budgets                id, user_id, category_id, amount                       -- standing monthly limit per category
savings_goals          id, user_id, name, icon, target, deadline, completed_at
goal_contributions     id, goal_id, user_id, amount, date

exercises              id, user_id, name, muscle, kind(strength|bodyweight|cardio|timed), archived_at
workouts               id, user_id, name, date, started_at, finished_at, duration_min, note
workout_sets           id, workout_id, user_id, exercise_id, position, set_index, reps, weight,
                       distance, duration_sec, done                           -- PRs computed from history
workout_templates      id, user_id, name, items(json: exerciseId, sets), position
body_metrics           id, user_id, date, weight, body_fat, waist             -- unique(user_id, date)

skills                 id, user_id, name, icon, target_hours, position, archived_at
study_sessions         id, user_id, skill_id, date, minutes, summary
resources              id, user_id, skill_id, title, url, kind, status
tils                   id, user_id, skill_id, date, text

books                  id, user_id, title, author, cover_url, total_pages, status, started_at,
                       finished_at, rating, review, ol_key
reading_logs           id, user_id, book_id, date, pages                      -- unique(book_id, date)
highlights             id, user_id, book_id, text, page

notes                  id, user_id, title, content(json), text, tags(json), pinned, updated_at
journal_entries        id, user_id, date, mood, energy, sleep_hours, gratitude, content -- unique(user_id, date)

goals                  id, user_id, title, metric(json), target, baseline, deadline, completed_at, archived_at
goal_milestones        id, user_id, goal_id, title, position, done_at
achievements_unlocked  id, user_id, key, tier, unlocked_at, seen_at

push_subscriptions     id, user_id, endpoint, p256dh, auth, device            -- unique(endpoint)
reminders              id, user_id, kind, ref_id, title, body, url, time, days(json), enabled, last_sent_date
```
(`created_at` omitted.)

---

## 7. Project Structure

```
track/
├─ src/
│  ├─ app/
│  │  ├─ (auth)/login/            # sign in / create the owner account
│  │  ├─ (app)/                   # every signed-in page; layout = top bar, dock, progress sync
│  │  │  ├─ page.tsx              # dashboard
│  │  │  ├─ habits/ money/ budget/ gym/ learning/ books/ notes/ journal/
│  │  │  ├─ goals/ progress/[year]/ horoscope/{compatibility,muhurta}/ settings/
│  │  │  └─ template.tsx          # page transition
│  │  ├─ api/                     # cron/reminders, export, import, habits/[id]/done, session/clear
│  │  ├─ icons/[size]/  manifest.ts  apple-icon.tsx
│  │  └─ layout.tsx  globals.css  # fonts, theme, tokens
│  ├─ components/
│  │  ├─ ui/                      # button, card, dialog, input, chips, segmented, …
│  │  ├─ motion/                  # SmoothScroll, Magnetic, Reveal, NumberTicker
│  │  ├─ charts/                  # SVG heatmap, ring, line, column, bar list
│  │  ├─ layout/                  # dock, more sheet, command palette, app header, section scope
│  │  ├─ pwa/                     # service worker registration, offline outbox sync
│  │  └─ <module>/                # habits, money, gym, learning, books, notes, journal, progress, horoscope, settings
│  ├─ db/
│  │  ├─ schema/                  # one file per module + enums.ts
│  │  └─ index.ts                 # pg pool + drizzle client (connects on first use)
│  ├─ server/
│  │  ├─ actions/                 # server actions per module
│  │  ├─ queries/                 # reads per module
│  │  ├─ astro/                   # Swiss Ephemeris wrapper
│  │  ├─ progress.ts  xp.ts       # progress snapshot, XP ledger
│  │  ├─ reminders.ts  push.ts    # scheduler, web push
│  │  ├─ export-format.ts         # export format + import validation
│  │  └─ data-transfer.ts  login-throttle.ts  …
│  ├─ lib/
│  │  ├─ auth/                    # jwt, session cookie, DAL
│  │  ├─ progress/                # levels, life score, achievements, goals, modules
│  │  ├─ habits/  money/  astro/  offline/
│  │  ├─ validators/              # zod schemas
│  │  └─ dates.ts  fitness.ts  reminders.ts  growth.ts  utils.ts
│  ├─ proxy.ts                    # quick auth redirect (Next 16 "middleware"); pages re-check
│  └─ instrumentation.ts          # in-process reminder scheduler
├─ public/sw.js                   # service worker: offline pages, push, notification clicks
├─ drizzle/                       # migrations
├─ scripts/migrate.mjs            # applies migrations (dev and Vercel build)
├─ ephe/                          # Swiss Ephemeris data files
├─ test/server-only-stub.ts       # tests sit next to the code (*.test.ts)
└─ .env.local                     # see .env.example
```

---

## 8. Build Roadmap (phases)

### Phase 0 — Foundation (Day 1–2) ✅ done
- `pnpm create next-app` (TS, Tailwind, App Router, `src/`), ESLint + Prettier.
- Tokens + fonts + theme provider + animated theme toggle.
- shadcn init, restyle to monochrome.
- `SmoothScroll` (Lenis), `Cursor`, `Magnetic`, `PageTransition`, `Reveal`, `NumberTicker`.
- App shell: sidebar, mobile nav, command palette skeleton.
- Drizzle + Postgres setup, session auth, `proxy.ts` + DAL protected `(app)` routes.
- *Later changes: the sidebar became the floating dock, the cursor was removed, SQLite moved to Postgres.*

### Phase 1 — Habits + Dashboard (Day 3–5) ✅ done
- Habit CRUD, daily check-in, heatmap, streak logic (+ unit tests).
- Done: check / count / duration / quit types, daily · specific days · N× per week, 7-day backfill strip, drag reorder, archive, XP ledger (+10 per habit, +25 perfect day). Streak freezes deferred to Phase 5.
- Dashboard v1 with today's habits and stats.

### Phase 2 — Money & Budget (Day 6–9) ✅ done
- Accounts, categories, transactions, recurring rules.
- Budgets per category, safe-to-spend, savings goals.
- Charts: income vs expense, net worth, category breakdown.
- Done: amounts stored in paise; budgets are standing monthly limits per category; recurring rules materialise on page load (pausing skips missed dates); every chart has a table view. Money XP deferred to Phase 5.

### Phase 3 — Gym (Day 10–13) ✅ done
- Exercise library (seeded), workout logger with rest timer, templates.
- PR detection, 1RM charts, volume per muscle, body metrics.
- Done: 32-exercise library + Push/Pull/Legs templates, autosaving logger with rest timer and live PRs, PRs computed from history (never stale), XP +30 per workout / +20 with a PR. Progress photos and a settable weekly target (fixed at 3) deferred.

### Phase 4 — Learning, Books, Notes, Journal (Day 14–18) ✅ done
- Skills + study sessions + focus timer + TIL.
- Books with Open Library search, reading logs, yearly goal.
- Notes with Tiptap, tags, search, linking.
- Journal with mood/sleep tracking.
- Done: focus timer survives reloads; Open Library search with manual fallback; books auto-finish at the last page; Tiptap notes with autosave, tags, pin, search; journal insights compare mood/sleep across gym, habit and study days. XP: study 15 per 25 min, book 100, journal 10. Linking notes to books/skills deferred.

### Phase 5 — Progress Engine (Day 19–22) ✅ done
- XP events, levels, per-module levels, Life Score.
- Achievement definitions + unlock evaluation + unlock animation.
- Goals linked to metrics. Trophy case page.
- Done: per-request progress snapshot (life score across modules, module levels, 17 tiered achievements, goal values) synced in the app layout after every mutation; streak freezes (1 per 7 days, max 2); budget XP.

### Phase 6 — Insights & Polish (Day 23–26) ✅ done
- Weekly summary, correlations, Year in Review.
- Micro-interactions pass, empty states, loading skeletons, reduced-motion audit.
- Keyboard shortcuts, export/import, PWA (installable on phone).
- Done: preferences (currency, kg/lb, week start, cursor, workout/learning/reading targets), account (name, password), JSON export/import, this-week vs last-week card, Monday summary notification, Year in Review, loading/error/404 pages. Weight goals stored in kg. Correlation insights live in the journal. Extra keyboard shortcuts beyond ⌘K not added.

### Phase 7 — Ship (Day 27–28) — partly done
- ✅ Deploy to Vercel + Neon Postgres (moved off SQLite/Turso; migrations run in `vercel-build`).
- ☐ Playwright flows. ☐ Lighthouse pass.

---

## 8b. Mobile, PWA & notifications ✅ done (added on request)
- Installable PWA (manifest, generated icons, iOS meta), tablet icon-rail layout, safe-area insets.
- Web Push via VAPID: per-device subscriptions, service worker with deep links and a "Mark done" action.
- Reminders (habit, journal, workout, study, reading, spending, custom) at local time, skipped when already done;
  in-process scheduler plus `/api/cron/reminders` for serverless.

## 8c. Vedic horoscope ✅ done (added on request)
- Positions from the **Swiss Ephemeris** (`sweph`, DE431 files in `/ephe`): sidereal Lahiri, true node, whole-sign houses.
- Natal chart: Rashi, Nakshatra/pada, Lagna, Navamsa (D9), dignity, combustion, North Indian D1/D9 charts, yogas and doshas.
- Vimshottari dasha (Maha, Antar, Pratyantar) with a timeline.
- Daily panchang (Vara, Tithi, Nakshatra, Yoga, Karana with end times, Moon phase, sunrise/sunset, moonrise/moonset),
  Rahu Kaal, Yamaganda, Gulika, Abhijit and Brahma Muhurta for the current place; Gochara transits from the Moon.
- English, Hinglish and Hindi.
- Licence note: the Swiss Ephemeris is AGPL (or a paid licence) — fine for a personal app; check before distributing.
- Reading from classical rules (Chandrabala, Tarabala, Chandrashtama, Rikta tithi, Sade Sati, Jupiter), week-ahead scores,
  module suggestions, dashboard card and a 07:00 notification. Validated against Sankrantis, Purnima and known 2026 transits.

## 8d. Security hardening ✅ done (December 2026)
- Sign-up locked to `OWNER_EMAIL` (required in production); check-and-create made atomic.
- Login throttling in Postgres: 10 failures per IP, 30 per email, per 15 minutes.
- Session revocation: `session_version` on users; a password change signs out other devices.
- Every update/delete filters on `userId` itself, not only after an ownership check; a test enforces it.
- Import: 50 MB limit counted on the bytes received; full schema validation, including references between rows.
- Reminder and notification links restricted to pages of the app (also in the service worker).

## 9. Quality Checklist
- [x] Streak / XP / budget math covered by unit tests (`src/lib/**/*.test.ts`).
- [x] Data export and import work, and imports are validated before replacing anything.
- [x] Lenis off on touch devices and with reduced motion; Motion respects reduced motion.
- [ ] Every log action works in ≤ 2 clicks / via `⌘K`.
- [ ] Optimistic UI on check-ins (instant feedback, rollback on error).
- [ ] No layout shift on theme switch; no hydration flashes.
- [ ] WCAG contrast AA in all three themes.
- [ ] End-to-end tests of the main flows (Playwright).

---

## 10. Future Ideas
- AI weekly review (summarise your week, suggest focus).
- Apple Health / Google Fit import for steps & sleep.
- Bank SMS / CSV statement import for transactions.
- Home-screen widgets.
- Shareable achievement cards.
