/**
 * The school this build belongs to.
 *
 * Every user-visible mention of the school in the register portal reads from
 * here: the name in its three forms, the principal who signs the reports, the
 * parent app this one hands off to, and the email domain new learner sign-in
 * addresses are suggested with. Standing this codebase up for a different
 * school means editing this one file (and swapping
 * `src/assets/school-badge.png`), not searching the source tree.
 *
 * What deliberately does NOT live here:
 *
 *  - Internal storage keys (`sunnydale:notifications-read`) and the WebView
 *    bridge protocol names (`sunnydale-host:request-session`,
 *    `sunnydale-host:session`). They are invisible to users, and renaming the
 *    bridge would break a session hand-off already in flight with the app.
 *  - Bank details. Those are entered under Admin > EFT payment details and
 *    live in the database, one row per school.
 *  - Code comments and test fixtures, which describe how the code works rather
 *    than what a user reads.
 */
export const SCHOOL = {
  /** Full name - printed on absentee and offence report headers. */
  name: "Eshowe Junior School",

  /** Short form - the caption under the badge on the app shell and sign-in. */
  shortName: "EJS",

  /** Bare name - used in phrases like "One Sunnydale account". */
  brandName: "Eshowe Junior",

  /** The parent-facing app this one points staff and parents at. */
  appName: "EJS One",
  appUrl: "https://ejs-one.vercel.app", // TBC - confirm domain

  /** Principal, as sign-off on absentee and offence reports. */
  principalName: "Mrs M Alwar",

  /** Domain suggested when creating a sign-in for a learner. */
  studentEmailDomain: "ejskzn.co.za",
} as const;
