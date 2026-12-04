import { describe, expect, it } from 'vitest';
import { attendanceDayLine, groupPeriodsByDate, periodChipLabel } from './attendance';
import type { Attendance, AttendanceRecord } from './types';

/** A day as the view hands it over; tests override only what they care about. */
function day(partial: Partial<Attendance>): Attendance {
  return {
    id: '00000000-0000-0000-0000-000000000000',
    student_id: '00000000-0000-0000-0000-000000000001',
    class_id: '00000000-0000-0000-0000-000000000002',
    attendance_date: '2026-10-01',
    status: 'present',
    notes: null,
    recorded_by: null,
    created_at: '2026-10-01T07:00:00+02:00',
    updated_at: '2026-10-01T07:00:00+02:00',
    periods_recorded: 3,
    periods_attended: 3,
    absent_at_roll_call: false,
    missed_periods: '',
    ...partial,
  };
}

function record(
  date: string,
  status: string,
  period: { name: string; sort_order: number } | null,
): AttendanceRecord {
  return {
    date,
    status,
    period_id: '00000000-0000-0000-0000-000000000003',
    periods: period && { ...period, is_roll_call: period.name.includes('Registration') },
  };
}

describe('groupPeriodsByDate', () => {
  it('groups by day and orders periods by the timetable, not by arrival', () => {
    const byDate = groupPeriodsByDate([
      record('2026-10-01', 'present', { name: 'Registration Period', sort_order: 8 }),
      record('2026-10-01', 'absent', { name: 'Period 3', sort_order: 3 }),
      record('2026-10-01', 'present', { name: 'Period 1', sort_order: 1 }),
      record('2026-10-02', 'present', { name: 'Period 2', sort_order: 2 }),
    ]);
    expect(byDate['2026-10-01'].map((p) => p.name)).toEqual([
      'Period 1',
      'Period 3',
      'Registration Period',
    ]);
    expect(byDate['2026-10-01'].map((p) => p.status)).toEqual(['present', 'absent', 'present']);
    expect(byDate['2026-10-02']).toHaveLength(1);
  });

  it('drops records whose period was deleted — a nameless chip says nothing', () => {
    const byDate = groupPeriodsByDate([
      record('2026-10-01', 'present', null),
      record('2026-10-01', 'present', { name: 'Period 1', sort_order: 1 }),
    ]);
    expect(byDate['2026-10-01']).toHaveLength(1);
    expect(byDate['2026-10-01'][0].name).toBe('Period 1');
  });

  it('is empty for a learner with no records', () => {
    expect(groupPeriodsByDate([])).toEqual({});
  });
});

describe('attendanceDayLine', () => {
  it('states present outright on a clean day', () => {
    expect(attendanceDayLine(day({}))).toBe('Present — attended every period recorded (3 of 3).');
  });

  it('reads naturally when only one period is on file', () => {
    expect(
      attendanceDayLine(
        day({ periods_recorded: 1, periods_attended: 1 }),
      ),
    ).toBe('Present — attended every period recorded (1 of 1).');
  });

  it('names every lesson bunked when the day verdict is still present', () => {
    expect(
      attendanceDayLine(
        day({
          status: 'present',
          periods_recorded: 4,
          periods_attended: 2,
          missed_periods: 'Period 3, Period 4',
        }),
      ),
    ).toBe('Did not attend: Period 3, Period 4. Attended 2 of 4 periods recorded.');
  });

  it('explains a roll-call absence without contradicting a child who attended six lessons', () => {
    expect(
      attendanceDayLine(
        day({
          status: 'absent',
          absent_at_roll_call: true,
          periods_recorded: 7,
          periods_attended: 6,
          missed_periods: 'Registration Period',
        }),
      ),
    ).toBe('Did not attend: Registration Period. Attended 6 of 7 periods recorded.');
  });

  it('uses the singular when one period is the whole day', () => {
    expect(
      attendanceDayLine(
        day({
          status: 'absent',
          absent_at_roll_call: true,
          periods_recorded: 1,
          periods_attended: 0,
          missed_periods: 'Registration Period',
        }),
      ),
    ).toBe('Did not attend: Registration Period. Attended 0 of 1 period recorded.');
  });

  it('says late without inventing an absence', () => {
    expect(
      attendanceDayLine(day({ status: 'late', periods_recorded: 2, periods_attended: 2 })),
    ).toBe('Late — attended every period recorded (2 of 2).');
  });

  it('still tells the truth when every period was missed but none can be named', () => {
    expect(
      attendanceDayLine(
        day({ status: 'absent', periods_recorded: 2, periods_attended: 0, missed_periods: '' }),
      ),
    ).toBe('Did not attend any of the 2 periods recorded.');
  });
});

describe('periodChipLabel', () => {
  it('marks the lesson that was not attended', () => {
    expect(
      periodChipLabel({ name: 'Period 4', status: 'absent', sortOrder: 4 }),
    ).toBe('✗ Period 4');
  });

  it('carries the present marker for an ordinary lesson', () => {
    expect(periodChipLabel({ name: 'Period 1', status: 'present', sortOrder: 1 })).toBe(
      '✓ Period 1',
    );
  });

  it('says late in words, because late still counts as attended', () => {
    expect(periodChipLabel({ name: 'Period 2', status: 'late', sortOrder: 2 })).toBe(
      'late: Period 2',
    );
  });
});
