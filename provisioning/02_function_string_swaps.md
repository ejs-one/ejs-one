# Function string swaps for a new school

These strings are baked into the edge-function source code. They are not in
any config file, so each school's copy of the repo needs these edits before
the functions are deployed (`PROVISIONING.md` phase B6).

Line numbers match the files as they are today (admissions 1.20.9, register
main). If a line has moved, search for the quoted string instead.

## Admissions (`sunnydale-apply-wiz/supabase/functions/`)

| # | File | Line | Current value | Replace with |
| - | ---- | ---- | ------------- | ------------ |
| 1 | `send-sms/index.ts` | 231 | `` `https://admissions.sunnydalesecondary.co.za/status?ref=...` `` | the new admissions domain |
| 2 | `send-sms/index.ts` | 413 | `"SDS-TEST"` | new application prefix + `-TEST` |
| 3 | `send-sms/index.ts` | 416 | `"https://admissions.sunnydalesecondary.co.za/status?ref=SDS-TEST"` | new domain + new test reference |
| 4 | `send-email/index.ts` | 136 | `"Sunnydale email test"` | new school short name in the test subject |
| 5 | `send-email/index.ts` | 139 | `"Test email from Sunnydale Admissions. ..."` | new school wording |
| 6 | `fill-registration/index.ts` | 130 | `.like("reference_number", "SDR-2027-%")` | new registration prefix + year |
| 7 | `fill-registration/index.ts` | 137 | `match(/SDR-2027-(\d+)/)` | the same prefix + year (this is a regex) |
| 8 | `fill-registration/index.ts` | 140 | `` return `SDR-2027-${...}` `` | the same prefix + year |

Notes:

- Line 45 of `send-sms/index.ts` mentions Sunnydale in a **code comment**.
  Comments are never swapped.
- The registration prefix (`SDR`) is a different prefix from the application
  prefix (`SDS`) that goes into the database (phase B5 / follow-up template).
  Pick both from the intake sheet; neither may collide with another school
  on this stack.
- All three `fill-registration` lines must use the SAME prefix and year.
  If they disagree, the function cannot find the last number it issued and
  registrations get duplicate or wrong reference numbers.

## Register (`school-register-keeper/supabase/functions/`)

| # | File | Line | Current value | Replace with |
| - | ---- | ---- | ------------- | ------------ |
| 1 | `absence-report-confirm/index.ts` | 148 | `Sunnydale Secondary: ...` (SMS prefix) | new school short name |
| 2 | `parent-link-code/index.ts` | 126 | `Sunnydale Secondary School: ...` (SMS prefix) | new school name |
| 3 | `send-daily-absence-sms/index.ts` | 17 | `const PUSH_TITLE = "Sunnydale Secondary"` | new school short name |

## Push channel - leave alone unless renaming everywhere together

- `send-daily-absence-sms/index.ts` line 20: `PUSH_CHANNEL = "sunnydale"`
- `send-notification-push/index.ts` line 14: `PUSH_CHANNEL = "sunnydale"`

The channel id is an internal identifier, not branding: keep `sunnydale`.
If you do rename it, rename it in all of these places at the same time:

1. `sunnydale-one/apps/mobile/app.json` -> `notifications.defaultChannel`
2. `sunnydale-one/apps/mobile/src/lib/push.ts` -> `CHANNEL_ID`
3. the two function lines above

If they do not match, pushes are silently dropped.

## After editing

1. Deploy per phase B4, from the school's own copy of the repo, to the
   school's own project (`--project-ref <new-ref>`).
2. Never deploy one school's functions at another school's project.
3. `npx tsc --noEmit` is not run over `supabase/functions/` by the repo
   checks; at minimum open each edited file and re-read the changed lines
   before deploying.
