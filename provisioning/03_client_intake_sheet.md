# Client intake sheet - new school

Copy this file for each new school and fill it in. Every field feeds a step
in `PROVISIONING.md`. Do not start phase B until this sheet is complete -
it is much harder to change after go-live.

Two kinds of placeholder appear in this stack:

- **Yours**: fields below, and `{{UPPERCASE}}` markers in the SQL templates.
- **Code's**: `{{refNumber}}`, `{{learnerName}}` and friends in SMS templates.
  Those are replaced by the code at send time. Never rename them.

## Identity

- Full legal name (as it appears on letterhead): ______________________
- Short name (used in SMS messages and page titles, e.g.
  "Sunnydale Secondary"): ______________________________________________
- Bare name for phrases, if different from the short name: ____________
- Badge/crest image (high resolution, square PNG): ____________________
- School colours as hex (only needed if the sign-in gradient should
  change): _____________________________________________________________

## Contact

- Physical address: ____________________________________________________
- Main phone number (printed in SMS messages): ________________________
- Principal's name: ___________________________________________________
- Email domain for staff accounts (e.g. `schoolname.ac.za`): __________

## Money

- Bank name: ___________________________________________________________
- Account name: ________________________________________________________
- Account number: _____________________________________________________
- Branch code and account type (if the bank asks for them): ____________
- Registration/deposit amount quoted in SMS (Sunnydale: R2700): ________
- School fees / hostel fees figures (admissions quotes these): _________

## References and dates

- Application prefix (Sunnydale: `SDS`): _______________________________
- Registration prefix, including the year (Sunnydale: `SDR-2027`): _____
  Both prefixes must not collide with any other school on this stack.
- Intake year: _________________________________________________________
- Application deadline: ________________________________________________
- Re-application deadline: _____________________________________________
- Late-application deadline: ___________________________________________
- Feedback date printed in the first SMS (Sunnydale: 1 August 2026): ___
- Payment deadline printed in the re-application SMS: __________________

## Technical

- Admissions site domain (Sunnydale:
  `admissions.sunnydalesecondary.co.za`): ______________________________
- Parent app / web domain: _____________________________________________
- SMS Worx account - client ID and API secret: ________________________
- Resend account - API key and from-address (admissions email): ________
- Google Maps coordinates for the attendance geofence, and radius in
  metres (Sunnydale: -28.887622, 31.483146, r=20): ____________________

## People

- Admins (real people, real emails - these go in `admin_whitelist`):
  ______________________________________________________________________
- Super-admins (must have signed up before the grant SQL will run):
  ______________________________________________________________________
- CES / admissions staff accounts: ______________________________________

## Decisions

- Language policy wording (Sunnydale: isiZulu FAL only, no Afrikaans):
  ______________________________________________________________________
- Play Store later, or sideload from a download page for now: __________
- [ ] Confirmed: this school gets its own Supabase project, Vercel
      projects, git copy and APK signing key. Nothing about this school
      may point at Sunnydale's accounts (POPIA).

## Notes for whoever fills this in

- SMS is always sent to the number on file for the application. There is
  no way to redirect it, so the phone number above must be correct.
- Never test SMS against real families: batch testing uses `dryRun` only.
- Keep this sheet with the school's file; it is the source of truth for
  every swap in phases B, D and E.
