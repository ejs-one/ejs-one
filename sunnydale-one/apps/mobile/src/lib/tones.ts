export type AttendanceStatus = 'present' | 'absent' | 'late' | 'excused';

const TONES: Record<AttendanceStatus, { bg: string; fg: string }> = {
  present: { bg: '#e6f7ee', fg: '#16a249' },
  absent: { bg: '#fdeeee', fg: '#db2424' },
  late: { bg: '#fef3e2', fg: '#f59f0a' },
  excused: { bg: '#e8edf4', fg: '#465467' },
};

export function statusTone(status: AttendanceStatus) {
  return TONES[status] ?? TONES.present;
}

const MEETING_TONES: Record<string, { bg: string; fg: string }> = {
  requested: { bg: '#fef3e2', fg: '#f59f0a' },
  confirmed: { bg: '#e6f7ee', fg: '#16a249' },
  declined: { bg: '#fdeeee', fg: '#db2424' },
  cancelled: { bg: '#e2e8f0', fg: '#475569' },
  completed: { bg: '#e8edf4', fg: '#465467' },
};

export function meetingTone(status: string) {
  return MEETING_TONES[status] ?? { bg: '#e2e8f0', fg: '#475569' };
}
