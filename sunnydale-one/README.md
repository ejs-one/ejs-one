# Sunnydale One

A parent communication app for schools: announcements, parent-teacher messaging, attendance, homework, events/calendar, and parent-teacher meeting requests — with a responsive **web app** and a native **mobile app** sharing one Supabase backend.

## Stack

| Layer    | Tech                                                     |
| -------- | -------------------------------------------------------- |
| Backend  | Supabase (Postgres, Auth, Realtime, Storage) + RLS       |
| Web      | Vite + React 19 + TypeScript + Tailwind CSS v4           |
| Mobile   | Expo (React Native, TypeScript)                          |
| Shared   | `@sunnydaleone/shared` — types + Supabase client factory |

## Repo layout

```
sunnydale-one/
├── apps/
│   ├── web/          Responsive web app (Vite + React)
│   └── mobile/       Expo app (iOS / Android)
├── packages/
│   └── shared/       Shared TypeScript types + Supabase client
└── supabase/
    ├── migrations/   Schema + RLS policies + triggers
    └── seed.sql      Demo data for local development
```

## Getting started

### 1. Start the local backend

Requires Docker running.

```powershell
npm run db:start        # supabase start --ignore-health-check (see Troubleshooting)
npx supabase db reset   # (re)apply migrations + seed demo data
npx supabase status     # note the API URL and anon public key
```

### 2. Configure the apps

```powershell
Copy-Item apps\web\.env.example apps\web\.env
Copy-Item apps\mobile\.env.example apps\mobile\.env
# fill the URL and anon key in both from `npx supabase status`
# (API_URL + ANON_KEY)
```

### 3. Run the apps

```powershell
npm install             # once, from the repo root (web + mobile + shared workspaces)
npm run dev             # web app on http://localhost:5173

cd apps\mobile
npx expo start          # mobile app (press i / a for simulator)
```

## Demo accounts (local seed)

Password for all: `Password123!`

| Email                | Role    |
| -------------------- | ------- |
| admin@school.test    | admin   |
| teacher@school.test  | teacher |
| parent@school.test   | parent  |

## Roles & permissions

Roles live in `profiles.role` and are enforced by Postgres **row-level security**, not just the UI:

- **admin** — manages people, classes, learners, parent links; can post school-wide; full read access (except private message threads, which are members-only by design).
- **teacher** — posts announcements/homework/events for classes they teach, records attendance, manages meeting requests for their learners.
- **parent** — sees content for their children's classes, marks announcements as read, RSVPs to events, requests meetings, chats with teachers.

Signup can only create `parent`/`teacher` accounts (whitelisted in a DB trigger); an admin promotes users to `admin`. Role changes and meeting participant fields are additionally protected by `BEFORE UPDATE` triggers.

## Features

- **Announcements** — school-wide or per-class, read receipts for parents
- **Messaging** — real-time 1:1 chat (Supabase Realtime), members-only threads
- **Attendance** — teachers mark present/absent/late/excused per date; parents view history
- **Homework** — teachers post assignments with due dates; parents see their child's class work
- **Events** — school or class calendar with RSVPs (going / maybe / can't)
- **Meetings** — parents request a parent-teacher meeting; teachers confirm/decline; both sides get notifications
- **Notifications** — in-app bell with live updates, fanned out by database triggers
- **Admin console** — people/roles, classes, learners, parent-student links

## Useful commands

```powershell
npm run typecheck       # TypeScript across web + shared + mobile
npm run build           # production build of the web app
cd apps\mobile
npx expo lint           # ESLint for the mobile app
npx tsc --noEmit        # typecheck the mobile app alone
cd ..\..
npx supabase db reset   # reset local DB (migrations + seed)
npx supabase migration new  # create a new migration file
```

## Deploying the backend to Supabase Cloud

1. Create a project at https://supabase.com/dashboard
2. `supabase link --project-ref <ref>`
3. `supabase db push` — applies `supabase/migrations`
4. Run `supabase/seed.sql` manually if you want demo data (skip in production)
5. Set the cloud URL/anon key in your `.env` files

## Troubleshooting

- **`supabase_auth` / `supabase_inbucket` report `unhealthy` on start** — the Supabase CLI currently pins `gotrue:v2.196.0`, whose image ships an empty `/bin/busybox`, so container health checks fail with `exec format error` while the services themselves run fine (verified via `/auth/v1/health` and a successful password grant). `npm run db:start` therefore passes `--ignore-health-check`.
- **Login returns 500 `unexpected_failure` ("Scan error on column confirmation_token: converting NULL to string")** — rows inserted into `auth.users` outside the API must set `confirmation_token`, `recovery_token`, `email_change_token_new` and `email_change` to `''` rather than NULL. `supabase/seed.sql` already does this; apply the same rule to any hand-rolled seed.
