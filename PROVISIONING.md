# Provisioning a new school

This is the runbook for standing up a second school on the Sunnydale stack:
**Sunnydale One + admissions + register portal**.

The plan is one copy per school. A new school gets its own Supabase project,
its own Vercel projects, its own domain, its own APK signing key, and its own
copy of the code. Nothing on school #2 ever points at Sunnydale's database —
the data must stay separate (POPIA), and the signing key must be different so
the two apps can sit on the same phone without fighting.

The front-end values (names, phone, bank, prefixes) already live in one file
per app, so most of the branding swap is four file edits:

| App | Config file |
| --- | --- |
| Admissions | `sunnydale-apply-wiz/src/lib/school.config.ts` |
| Register portal | `src/lib/school.config.ts` |
| Sunnydale One web + Android | `sunnydale-one/packages/shared/src/school.config.ts` |

Everything below is the rest of the work: accounts, database, backend strings,
builds, data, and go-live checks.

---

## Phase A — Get the school's details first

Do not start Phase B until you have all of this. It is much harder to change
after go-live.

A ready-to-send copy of this list is `provisioning/03_client_intake_sheet.md`:
fill one in per client and keep it with the school's file.

- [ ] Full name, short name, and the bare name used in phrases
- [ ] Badge/crest image (high resolution, square)
- [ ] Physical address, main phone number, principal's name
- [ ] Email domain (e.g. `schoolname.ac.za`) for staff accounts
- [ ] Bank name, account name, account number, and the deposit amount
- [ ] School fees / hostel fees figures (admissions quotes these)
- [ ] Reference prefixes for applications and registrations (Sunnydale uses
      `SDS-` and `SDR-` — pick a fresh pair, they must not collide)
- [ ] Intake year and the application/re-application/late deadlines
- [ ] Language policy wording (Sunnydale: isiZulu FAL only, no Afrikaans)
- [ ] Their own domain for the admissions site (Sunnydale:
      `admissions.sunnydalesecondary.co.za`)
- [ ] SMS provider account (SMS Worx) — client ID and API secret
- [ ] Resend account for admissions emails (API key + from-address)
- [ ] Who gets admin and super-admin (real people, real emails)
- [ ] Google Maps coordinates for the attendance geofence
- [ ] Confirm: Play Store later, or sideload from a download page for now

---

## Phase B — Supabase (new project)

### B1. Create the project

- [ ] Create a new Supabase project (pick a region close to the school).
- [ ] Save the DB password somewhere safe. It is shown once.
- [ ] Do **not** reuse `nkgtkbuvrsmstastevib` for anything.

### B2. Run the migrations

Both sets run against the same empty database, **merged into one list and
sorted by filename** - not one set after the other. The two sets interleave
in time (register February and September files sit between admissions April
and October files) and the live database was built in that interleaved
order.

| Repo | Migrations | What it builds |
| --- | --- | --- |
| `school-register-keeper` | `supabase/migrations` (88 files) | Register portal + merged parent app schema, roles, fees, messaging, geofence, storage |
| `sunnydale-apply-wiz` | `supabase/migrations` (44 files) | Applications, referrals, registrations, SMS/email logs, admin whitelist |

Do **not** run the third set (`sunnydale-one/supabase/migrations/`). The
register set already creates everything in it, including `attendance` - as a
view. Running the third set would turn `attendance` into a table and break
attendance history.

**The three known exceptions** - everything else must run clean. If any
other file errors, stop and investigate:

| File | Expected result | Why |
| --- | --- | --- |
| `20260209082519` (register), run with `ON_ERROR_STOP=0` | exactly 2 errors: `type "app_role" already exists`, `relation "user_roles" already exists` | the pre-step created both; the rest of the file must apply |
| `20260403154807` (admissions), run with `ON_ERROR_STOP=0` | exactly 3 errors: the same two, plus `trigger "on_auth_user_created" for relation "auth.users" already exists` | the rest of the file must apply - it creates `admin_whitelist`, `is_admin` and the whitelist-to-admin signup hook |
| `20261025184000` (register, first super admins) | **fails** with `No auth.users row for ...` | no accounts exist yet. The file commits its `sync_profile_role()` function before the failing block and nothing follows it. Check `sync_profile_role` exists, then continue; the real super-admin grant is B5 section G |

- [ ] **Pre-step**: run `provisioning/00_fresh_db_prestep.sql` on the empty
      project first. It creates the `app_role` enum with all eight values and
      the `user_roles` table. Without it the replay dies on the first write
      of `role = 'clerk'` / `'parent'` / `'user'` - those enum values have
      no migration that adds them (they were added by hand on live).
- [ ] Merge both migration folders into one list and sort by filename.
      There are 132 files, with no filename or timestamp collisions between
      the two sets.
- [ ] The four known cross-set duplicates are already accounted for:
      `app_role` and `user_roles` (the pre-step), `on_auth_user_created`
      (expected error in the table above), and `protect_parent_link_otp_fields`
      (both sets drop it before recreating it). The storage bucket inserts do
      not collide either: distinct ids, and the register's inserts use
      `ON CONFLICT DO NOTHING`.
- [ ] Run each file on its own: `psql -v ON_ERROR_STOP=1 -f <file>`. Do not
      wrap the replay in one big transaction - some migrations use
      `ALTER TYPE ... ADD VALUE`.
- [ ] **Ordering exception**: when you reach
      `20261025090000_staff_authorization_cull.sql` (admissions), first run
      `20261025150000_guard_fee_money_functions.sql` (register), then run
      the cull. The cull asserts that both fee functions already contain the
      admin-or-clerk guard; in plain filename order those guarded
      definitions come six hours later and the cull aborts. Everything the
      guard file needs (`app.raise_if_not` from Oct 4, the fee tables from
      September) is already in place at that point.
- [ ] Also run `drizzle/migrations/0000_add_subject_roster_configuration.sql`
      near the end. It lives outside `supabase/migrations`, so nothing runs
      it for you; it adds `class_subject_teachers.roster_configured`, which
      the live database has.
- [ ] Do **not** use `npx supabase db push` for this replay: the two
      exception files must run partially, which a transactional push cannot
      do, and after a psql replay the CLI's migration ledger is empty - it
      would try to re-apply everything. If you do point the CLI at the new
      project for anything, keep `project_id` in both `config.toml` files
      switched back to Sunnydale's ref afterwards - both repos currently
      carry `nkgtkbuvrsmstastevib`.

#### End-state checks

Save as a file and run with `psql -f`. All five must pass:

```sql
-- 1. Eight role values
select enum_range(null::public.app_role);
-- expect: {admin,user,clerk,ces,teacher,prefect,parent,super_admin}

-- 2. attendance is a view, not a table
select table_type from information_schema.tables where table_name = 'attendance';
-- expect: VIEW

-- 3. exactly one capture_fee_payment, the 4-argument one
select p.oid::regprocedure::text
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname = 'capture_fee_payment';
-- expect: one row: capture_fee_payment(text,numeric,text,text)

-- 4. both fee functions are admin-only (no clerk left)
select p.proname,
       position('is_clerk' in pg_get_functiondef(p.oid)) > 0 as has_clerk,
       position('is_admin'  in pg_get_functiondef(p.oid)) > 0 as has_admin
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('toggle_fee_block_override', 'refresh_learner_balances');
-- expect: two rows, has_clerk = false, has_admin = true

-- 5. the clerk write policies are gone (clerk reads stay)
select policyname from pg_policies
where schemaname = 'public'
  and policyname in ('Admins and clerks can update enrolled_learners',
                     'Admins and clerks can insert learner_balances',
                     'Admins and clerks can update learner_balances');
-- expect: zero rows
```

### B3. Extensions

- [ ] `pg_cron`, `pg_net`, and `supabase_vault` are needed (the register code
      uses `net.http_post` and keeps secrets in the vault). Check they are
      enabled on the new project.
- [ ] Confirm they are included in the backup plan. Sunnydale's backup does
      not currently cover them — do not repeat that.

### B4. Edge functions

Both repos ship functions. Deploy them to the new project.

- [ ] Admissions: `analyze-document`, `create-teacher`, `fill-registration`,
      `force-verify-user`, `send-email`, `send-sms`
- [ ] Register: `absence-report-confirm`, `admin-reset-password`,
      `ai-alerts-scan`, `ai-analytics-compute`, `ai-copilot-chat`,
      `ai-report-generate`, `create-teacher`, `force-verify-user`,
      `list-users-verification`, `livekit-token`, `parent-link-code`,
      `resend-verification`, `send-absence-sms`, `send-custom-sms`,
      `send-daily-absence-sms`, `send-notification-push`
- [ ] Keep the `verify_jwt` settings from `school-register-keeper/supabase/config.toml`
      (11 register functions are deliberately `verify_jwt = false` because they
      are called by parents or by the database with a shared secret).
- [ ] Set the secrets on the new project:

  | Secret | Used by |
  | --- | --- |
  | `SMSWORX_CLIENT_ID`, `SMSWORX_API_SECRET` | both apps' SMS |
  | `RESEND_API_KEY`, `EMAIL_FROM` | admissions email |
  | `GOOGLE_API_KEY` | admissions document analysis |
  | `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | register video meetings |
  | `LOVABLE_API_KEY` | register AI features |
  | `CRON_SECRET` | daily SMS job, and the push trigger's `x-cron-secret` (the functions read it from their environment) |
  | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | set automatically on deploy |

- [ ] Generate a **new** `CRON_SECRET` for this school and set it as a
      function secret (`npx supabase secrets set CRON_SECRET=... --project-ref
      <new-ref>`). Never copy Sunnydale's. The same value also goes into the
      vault as `notification_push_secret` (follow-up template section E) and
      into the cron job's `x-cron-secret` (section F).

### B5. Backend school-specific values (the follow-up migration)

The migrations seed Sunnydale's values. After they run, take
`provisioning/01_school_followup_TEMPLATE.sql`, replace every
`{{UPPERCASE}}` placeholder (if any `{{` remains, STOP - do not run it),
and apply it with `psql -v ON_ERROR_STOP=0 -f <file>`: section G fails on
purpose until the first account exists (see below), everything before it
must be clean. It covers:

- [ ] **Reference prefix** — redefines `public.generate_reference_number()`
      with the new school's application prefix in both branches (the
      new-application branch and the re-application `...-R-` branch). This
      is the `SDS-` you see in every reference number.
- [ ] **SMS templates** — rewrites all 12 rows in `sms_templates`: school
      name, phone number, deposit amount, domain and dates. (Sunnydale's
      texts start with `Sunnydale Secondary:` and quote `035 474 1236` and
      `R2700`.) Keep the lowercase runtime placeholders (`{{refNumber}}`,
      `{{learnerName}}`, `{{applicationLink}}`, `{{decisionNote}}`,
      `{{previousRefNumber}}`) exactly as they are — the code replaces
      those at send time.
- [ ] **Admin whitelist** — removes the seeded `admin@sunnydale.co.za` and
      inserts the new school's admin addresses. This must be in place
      before the first account signs up: the signup trigger turns a
      whitelisted email into an admin automatically.
- [ ] **Clerk read policies** — live Sunnydale has two SELECT policies no
      migration creates (`Admins and clerks can read learner_balances` and
      `...read enrolled_learners`, both added by hand). The template
      includes them; keep that section or clerks see blank finance screens.
- [ ] **Push trigger URL** — migration `20261011120000` hardcodes
      Sunnydale's project URL inside `app.queue_notification_push()`. The
      template re-runs that function with the new project ref, and section E
      covers seeding the vault secret `notification_push_secret` with the
      same value as `CRON_SECRET`. Without that secret pushes are silently
      skipped (the in-app bell still works).
- [ ] **Role grants (section G)** — the migration
      `20261025184000_grant_first_super_admins.sql` fails on a fresh
      database on purpose (B2 exception 3). The template's section G is the
      real grant: run it **after** the first admin account has signed up.
      It fails loudly if the account does not exist yet and is safe to
      re-run. Only SQL can do this — `20261025185000` blocks every admin
      from granting privileged roles.
- [ ] **Scheduled job** — the daily-absence SMS cron job exists only in
      Sunnydale's live database, not in any migration. The template creates
      it: weekday mornings, calling
      `https://<new-ref>.supabase.co/functions/v1/send-daily-absence-sms`
      with the new anon key and a new `x-cron-secret`. pg_cron runs in UTC;
      the template keeps Sunnydale's `10 8 * * 1-5` (08:10 UTC = 10:10
      SAST) — change it if the school wants a different hour.

Left alone on purpose: migration `20260506053834` contains a hard-coded
`vg@sunnydalesecondary.co.za`, but it is a one-time data backfill for a
Sunnydale teacher's class, not a policy condition. On a fresh database it
matches nothing and inserts nothing.

### B6. Strings baked into the functions themselves

These are code, not data, so they need a small edit in the new school's copy of
each repo before the functions are deployed (B4). The full list with line
numbers is in `provisioning/02_function_string_swaps.md`; the short version:

**Admissions (`sunnydale-apply-wiz/supabase/functions/`)**

- [ ] `send-sms/index.ts` — the `{{applicationLink}}` origin (two places:
      the real link and the test link) and the `SDS-TEST` test reference
- [ ] `send-email/index.ts` — test subject and body fallbacks
- [ ] `fill-registration/index.ts` — the registration prefix in three places
      (`SDR-2027-` today): the lookup pattern, the regex and the generated
      string. All three must use the same new prefix and year.

**Register (`school-register-keeper/supabase/functions/`)**

- [ ] `absence-report-confirm/index.ts` — SMS prefix
- [ ] `parent-link-code/index.ts` — SMS prefix
- [ ] `send-daily-absence-sms/index.ts` — `PUSH_TITLE` (swap); `PUSH_CHANNEL`
      stays `sunnydale` by default
- [ ] `send-notification-push/index.ts` — `PUSH_CHANNEL` stays `sunnydale`
      by default

If you rename `PUSH_CHANNEL`, rename it in all three places together:
`app.json` → `notifications.defaultChannel`, `apps/mobile/src/lib/push.ts`
→ `CHANNEL_ID`, and the two functions above. They must match or pushes are
silently dropped.

---

## Phase C — Vercel (three projects)

| Project | Serves | Deploy style |
| --- | --- | --- |
 `sunnydaleone` equivalent | Sunnydale One web + `/register` proxy | Manual: `npx vercel pull --yes --environment=production` → `npx vercel build --prod` → `npx vercel deploy --prebuilt --prod` |
 `register-keeper` equivalent | Register portal standalone | GitHub Actions (`deploy-register.yml`) — needs a valid `VERCEL_TOKEN` in repo secrets |
 admissions | Public admissions site | Auto-deploys on push to GitHub |

- [ ] Create the three projects under the school's own account/team.
- [ ] Set env vars per project:
  - Sunnydale One web: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
  - Register portal: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`,
    `VITE_SUPABASE_PROJECT_ID` (and `VITE_BASE_PATH` where it is served under
    `/register`)
  - Admissions: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`,
    `VITE_SUPABASE_PROJECT_ID`
  - Android build: `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`,
    and optionally `EXPO_PUBLIC_WEB_URL` (overrides `SCHOOL.appUrl` for a
    staging build)
- [ ] Attach the school's domains and DNS (admissions domain, parent app
      domain). The domain you pick here is what goes into
      `SCHOOL.appUrl` and `SCHOOL.cesUrl`.
- [ ] Generate a `VERCEL_TOKEN` for the new repo secrets — do not copy
      Sunnydale's (its token is dead, which is why Sunnydale's register deploys
      fail right now).

---

## Phase D — Code and asset swaps in the new school's copy

- [ ] Fill in the three `school.config.ts` files (table at the top).
- [ ] Swap the images:
  - `sunnydale-apply-wiz/src/assets/school-crest.png`
  - `school-register-keeper/src/assets/school-badge.png`
  - `sunnydale-one/apps/web/public/school-badge.png`
  - `sunnydale-one/apps/mobile/assets/` — `school-badge.png`, `icon.png`,
    `favicon.png`, splash and adaptive icons, `notification-icon.png`
- [ ] `sunnydale-one/apps/web/index.html` — `<title>` and
      `apple-mobile-web-app-title` (hard-coded, not in the config).
- [ ] `sunnydale-one/apps/mobile/app.json` — `name`, `slug`, `scheme`,
      `bundleIdentifier` / `package` (a **new** package id, e.g.
      `za.co.theirschool.one`), notification icon and channel.
- [ ] School colours: the register portal's sign-in page
      (`src/pages/Auth.tsx`) paints a background gradient in the school's
      colours. Update it if the new school's colours differ. The web app
      itself is neutral slate and needs no change.
- [ ] Bump `APP_VERSION` in `sunnydale-apply-wiz/src/lib/version.ts` (repo
      rule) and check the version on the admissions footer.
- [ ] Leave alone on purpose: the `sunnydale.*` storage keys, the
      `sunnydale-host:*` bridge protocol names, and `@sunnydaleone/shared`.
      They are invisible to users and renaming them breaks saved drafts and
      the session hand-off.

---

## Phase E — Android APK

- [ ] New keystore for the new school, in its own directory. The signing key
      must never change once shipped — an app update with a different key
      refuses to install over the old one.
- [ ] Point the build at it (`SUNNYDALE_KEYSTORE_DIR` in the build
      environment).
- [ ] Follow `sunnydale-one/apps/mobile/RELEASING.md` (steps 1–6): build the
      release APK without EAS, sign it, verify with `apksigner`, and check
      `versionCode`.
- [ ] Put the APK in the web app's `public/downloads/` with a name built from
      `SCHOOL.appFileBase`, and update `public/app-version.json`
      (`version`, `versionCode`, `downloadUrl`, `notes`).
- [ ] Deploy the web app so `/download` and `/app-version.json` are live.
- [ ] Install it on a real phone from the download page and sign in. This is
      the check nobody has done for Sunnydale yet — do it here.

---

## Phase F — Data and go-live

- [ ] **First admin**: create the account, add it to `admin_whitelist`, grant
      the role. Only `super_admin` can grant admin/ces/super_admin.
- [ ] **Staff**: teachers, prefects, clerks via User Management.
- [ ] **Learners**: run the register import (CSV). This list is authoritative
      for attendance and fees. Make sure the import carries ID numbers —
      without them learners cannot link themselves to parents.
- [ ] **Classes and grades**: create them in the register portal.
- [ ] **Geofence**: Admin → Geofence, enter the school's coordinates and
      radius (the migration creates the table empty; there is no seed).
- [ ] **EFT details**: Admin → EFT payment details, then publish them. Also
      empty until entered.
- [ ] **Admissions school settings**: set deadlines, fees and principal in the
      admin dashboard (these live in the admin's browser, so each admin sets
      them once; the defaults now come from `school.config.ts`).
- [ ] **SMS**: point at the new SMS Worx account. Test with `dryRun` only.
      Never send a test message to a real family.
- [ ] **Smoke tests**:
  - [ ] Admissions public form submits and produces the new prefix
  - [ ] Status lookup asks for reference + phone and returns only with both
  - [ ] Document upload and the `applicationLink` in an SMS point at the new domain
  - [ ] Register sign-in, attendance capture, geofence check-in
  - [ ] EFT payment page shows the new bank details
  - [ ] Parent app download link works on a real phone
  - [ ] A push notification arrives (channel name matches)

---

## Phase G — Keep the two schools apart

- [ ] One git copy per school (a fork or a `school/<name>` branch), so config,
      asset and function-string edits never leak between schools. Merging two
      schools' configs back and forth is how mistakes happen.
- [ ] Never run Sunnydale's migrations against school #2's project or the
      other way round.
- [ ] Separate Vercel accounts/teams, separate Supabase projects, separate
      keystore.
- [ ] Backups for the new project: enable PITR, verify the storage schema,
      `pg_cron`, `pg_net` and the vault are covered, and keep the keystore
      copy off this machine.

---

## Where the Sunnydale-specific values live today

Quick reference when something still says "Sunnydale" after a swap:

| Where | What | When it changes |
| --- | --- | --- |
 `src/lib/school.config.ts` (each repo) | names, phone, bank, prefixes, domain | Step 1 (done) |
 `sunnydale-one/packages/shared/src/school.config.ts` | web + Android identity | Step 1 (done) |
 `index.html`, `app.json`, asset images | titles, package id, logos | Phase D |
 DB: `sms_templates`, `admin_whitelist` | seeded SMS wording, admin emails | Phase B5 |
 DB: `generate_reference_number()` | `SDS-` prefix | Phase B5 |
 DB: `cron.job` | daily SMS job URL and secret | Phase B5 |
 Function source files | SMS/push wording, `applicationLink` | Phase B6 |
 Admin UI | geofence, EFT details, deadlines | Phase F |
 `provisioning/` folder | replay pre-step, follow-up migration template, function swap list, intake sheet | Phase B (new school only) |
 Comments, `sunnydale.*` storage keys, `sunnydale-host:*`, `@sunnydaleone/shared` | internal, invisible | Never |
