/**
 * The app_role enum. 'admin', 'teacher' and 'parent' are what this app mostly
 * acts on, but prefect, clerk, ces, user and super_admin all exist in the
 * database, and a role read from a profile has to be honest about what it can
 * be.
 *
 * super_admin has to be here for the same reason: `profiles.role` genuinely
 * holds it, and a union that omits it makes every read a lie that TypeScript
 * cannot check — `fetchMyRoles` casts raw rows to this type.
 */
export type Role =
  | 'admin'
  | 'super_admin'
  | 'teacher'
  | 'parent'
  | 'prefect'
  | 'clerk'
  | 'ces'
  | 'user';
export type AttendanceStatus = 'present' | 'absent' | 'late' | 'excused';
export type MeetingStatus =
  | 'requested'
  | 'confirmed'
  | 'declined'
  | 'cancelled'
  | 'completed';
export type RsvpStatus = 'going' | 'maybe' | 'not_going';

export interface Profile {
  id: string;
  role: Role;
  full_name: string;
  email: string | null;
  phone: string | null;
  avatar_url: string | null;
  /** 'pending' | 'approved' | 'rejected' — approval happens in the Register app. */
  account_status?: string | null;
  created_at: string;
  updated_at: string;
}

export interface Class {
  id: string;
  name: string;
  grade_level: string | null;
  academic_year: string;
  teacher_id: string | null;
  description?: string | null;
  created_at: string;
  updated_at: string;
}

export interface Student {
  id: string;
  full_name: string;
  date_of_birth: string | null;
  class_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface ParentStudent {
  parent_id: string;
  student_id: string;
  created_at: string;
}

export type LinkRequestStatus = 'pending' | 'approved' | 'rejected';

/** How a link request came to be decided. Both routes stay open. */
export type DecisionChannel = 'sms' | 'admin';

/**
 * A parent's claim that they are linked to a learner, awaiting a decision.
 *
 * A decided request is permanent — there is no delete policy once the status
 * leaves 'pending', because a decision about a child's access is the audit
 * trail. A parent may withdraw their own request only while it is pending.
 */
export interface ParentLinkRequest {
  id: string;
  parent_id: string;
  student_id: string;
  evidence_phone: string | null;
  evidence_student_number: string | null;
  /** The name shown to the parent at the moment they claimed. Not a verified fact. */
  learner_name: string | null;
  status: LinkRequestStatus;
  rejection_reason: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  /** Non-zero once a code went out and the wrong one was entered. */
  otp_attempts: number;
  otp_sent_at: string | null;
  /** Set when a code proved possession of the number on file. */
  verified_at: string | null;
  decision_channel: DecisionChannel | null;
  created_at: string;
}

/** One row from find_learners_by_phone. */
export interface LearnerMatch {
  student_id: string;
  full_name: string;
  student_number: string;
  class_name: string;
}

/**
 * A parent's explanation of a specific day's absence.
 *
 * A claim, not a fact: it records that a parent said something, exactly as a
 * link request records that a parent claimed a relationship. Nothing here
 * verifies the reason is true. What is verified is that the reporter is linked
 * to the learner they are reporting about.
 */
export type AbsenceReportStatus = 'pending' | 'noted';

export interface AbsenceReport {
  id: string;
  student_id: string;
  parent_id: string;
  /** The day this report is about. Not necessarily today. */
  report_date: string;
  reason: string;
  status: AbsenceReportStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Announcement {
  id: string;
  author_id: string | null;
  /** Targeted classes, or null for the whole school. */
  class_ids: string[] | null;
  title: string;
  body: string;
  attachment_url: string | null;
  requires_acknowledgement: boolean;
  created_at: string;
  updated_at: string;
}

export interface AnnouncementRead {
  announcement_id: string;
  parent_id: string;
  read_at: string;
  acknowledged_at: string | null;
  ack_comment: string | null;
}

export interface Conversation {
  id: string;
  created_by: string | null;
  last_message_at: string | null;
  created_at: string;
}

export interface ConversationParticipant {
  conversation_id: string;
  user_id: string;
  joined_at: string;
}

export interface Message {
  id: string;
  conversation_id: string;
  sender_id: string | null;
  body: string;
  attachment_url: string | null;
  created_at: string;
}

export interface Attendance {
  id: string;
  student_id: string;
  class_id: string | null;
  attendance_date: string;
  status: AttendanceStatus;
  notes: string | null;
  recorded_by: string | null;
  created_at: string;
  updated_at: string;
  /**
   * A day is a roll-up of the register's per-period records, and the school texts a
   * parent when the child missed the roll call. These four fields are what let the
   * app agree with that text and then explain itself, instead of showing 'absent'
   * with nothing behind it.
   */
  /** How many periods have a record for this day. */
  periods_recorded: number;
  /** How many of those the child was present or late for. */
  periods_attended: number;
  /** True when the missed period is the roll call the absence SMS is sent from. */
  absent_at_roll_call: boolean;
  /** Names of the periods missed, comma separated. Empty when none. */
  missed_periods: string;
}

/**
 * One row of the register's per-period attendance: the lesson-level truth the
 * daily `attendance` view rolls up from. Parents read these directly (RLS
 * admits a parent only for their linked learners), which is what lets a day in
 * the app name the lesson that was missed instead of only counting it.
 */
export interface AttendanceRecord {
  /** The base table's column is `date` — only the view renames it. */
  date: string;
  /** 'present', 'absent' or 'late', exactly as the register wrote it. */
  status: string;
  period_id: string;
  /** Embedded periods row; null only when the period was deleted after the fact. */
  periods: {
    name: string;
    sort_order: number;
    is_roll_call: boolean;
  } | null;
}

export interface Assignment {
  id: string;
  class_id: string;
  teacher_id: string | null;
  title: string;
  description: string;
  due_date: string;
  attachment_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface SchoolEvent {
  id: string;
  title: string;
  description: string;
  location: string | null;
  starts_at: string;
  ends_at: string | null;
  class_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface EventRsvp {
  id: string;
  event_id: string;
  user_id: string;
  response: RsvpStatus;
  created_at: string;
}

export interface Meeting {
  id: string;
  student_id: string;
  teacher_id: string;
  parent_id: string;
  scheduled_at: string;
  duration_minutes: number;
  status: MeetingStatus;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface AppNotification {
  id: string;
  user_id: string;
  type: string;
  title: string;
  body: string;
  link: string;
  read_at: string | null;
  created_at: string;
}

/** Route paths per feature, shared by web and mobile navigation. */
export const ROUTES = {
  announcements: '/announcements',
  messages: '/messages',
  attendance: '/attendance',
  assignments: '/assignments',
  events: '/events',
  meetings: '/meetings',
  myChildren: '/my-children',
  reportAbsence: '/report-absence',
  fees: '/fees',
  learnerLog: '/learner-log',
} as const;
