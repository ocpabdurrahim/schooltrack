import { describe, expect, it } from 'vitest';
import {
  type TrendDay,
  buildStudentBreakdown,
  lastDays,
  longDate,
  longMonth,
  percentOf,
  trendSummary,
} from './dashboard';
import { effectiveAttendanceMonthStart, effectiveAttendanceStartDate } from './attendance';

const day = (date: string, marked: number, present: number, kind: TrendDay['kind'] = 'working'): TrendDay =>
  ({ date, kind, marked, present, percent: percentOf(present, marked) });

describe('lastDays', () => {
  it('ends with today and runs oldest first', () => {
    expect(lastDays('2026-11-16', 7)).toEqual([
      '2026-11-10', '2026-11-11', '2026-11-12',
      '2026-11-13', '2026-11-14', '2026-11-15', '2026-11-16',
    ]);
  });

  it('crosses a month boundary', () => {
    expect(lastDays('2026-03-02', 4)).toEqual(['2026-02-27', '2026-02-28', '2026-03-01', '2026-03-02']);
  });

  it('crosses a leap day and a year', () => {
    expect(lastDays('2028-03-01', 2)).toEqual(['2028-02-29', '2028-03-01']);
    expect(lastDays('2027-01-01', 2)).toEqual(['2026-12-31', '2027-01-01']);
  });
});

describe('percentOf', () => {
  it('is present out of marked', () => {
    expect(percentOf(18, 24)).toBe(75);
    expect(percentOf(24, 24)).toBe(100);
  });

  it('gives no percentage when nothing was marked — unmarked is not absent', () => {
    expect(percentOf(0, 0)).toBeNull();
  });
});

describe('trendSummary', () => {
  it('weighs the window by children marked, not by days', () => {
    // One child marked present on Monday must not count as much as four
    // hundred on Tuesday: the mean of the daily percentages would say 75%.
    const days = [day('2026-11-16', 1, 1), day('2026-11-17', 400, 200)];
    expect(trendSummary(days).average).toBe(50);
  });

  it('ignores weekends and holidays entirely', () => {
    const days = [
      day('2026-11-20', 0, 0, 'weekend'),
      day('2026-11-21', 0, 0, 'holiday'),
      day('2026-11-22', 10, 9),
    ];
    const s = trendSummary(days);
    expect(s.working).toBe(1);
    expect(s.taken).toBe(1);
    expect(s.missed).toEqual([]);
    expect(s.average).toBe(90);
  });

  it('names the working days nobody marked', () => {
    const days = [day('2026-11-16', 0, 0), day('2026-11-17', 20, 20)];
    const s = trendSummary(days);
    expect(s.missed).toEqual(['2026-11-16']);
    expect(s.taken).toBe(1);
    expect(s.working).toBe(2);
    expect(s.average).toBe(100);
  });

  it('has no figure at all for a window with nothing marked', () => {
    expect(trendSummary([day('2026-11-16', 0, 0)]).average).toBeNull();
  });
});

describe('longDate and longMonth', () => {
  it('read the date in UTC', () => {
    expect(longDate('2026-11-16')).toBe('Monday, 16 November 2026');
    expect(longDate('2026-01-01')).toBe('Thursday, 1 January 2026');
    expect(longMonth('2026-11')).toBe('November 2026');
  });
});

describe('effectiveAttendanceStartDate', () => {
  it('resets to 1 January when auto-reset is enabled and no start date is set', () => {
    expect(effectiveAttendanceStartDate('2026-12-31', null)).toBe('2026-01-01');
    expect(effectiveAttendanceStartDate('2027-01-01', { sessionLabel: '2027', attendanceAutoResetJan1: true })).toBe('2027-01-01');
  });

  it('starts at session 1 January when a future session such as 2027 is active before 1 January', () => {
    expect(
      effectiveAttendanceStartDate('2026-12-31', { sessionLabel: '2027', attendanceAutoResetJan1: true }),
    ).toBe('2027-01-01');
    expect(
      effectiveAttendanceMonthStart('2026-12-31', { sessionLabel: '2027', attendanceAutoResetJan1: true }),
    ).toBe('2027-01-01');
  });

  it('respects an explicit later manual attendance start date', () => {
    expect(
      effectiveAttendanceStartDate('2027-01-15', {
        sessionLabel: '2027',
        attendanceAutoResetJan1: true,
        attendanceStartDate: '2027-01-05',
      }),
    ).toBe('2027-01-05');
    expect(
      effectiveAttendanceMonthStart('2027-01-15', {
        sessionLabel: '2027',
        attendanceAutoResetJan1: true,
        attendanceStartDate: '2027-01-05',
      }),
    ).toBe('2027-01-05');
    // Once the next year arrives, 1 January wins over last year's manual date.
    expect(
      effectiveAttendanceStartDate('2028-01-02', {
        sessionLabel: '2028',
        attendanceAutoResetJan1: true,
        attendanceStartDate: '2027-01-05',
      }),
    ).toBe('2028-01-01');
  });

  it('ignores future-session auto-reset when Jan 1 auto-reset is turned off without a manual date', () => {
    expect(
      effectiveAttendanceStartDate('2026-12-31', { sessionLabel: '2027', attendanceAutoResetJan1: false }),
    ).toBe('2026-01-01');
    expect(
      effectiveAttendanceStartDate('2027-02-10', {
        sessionLabel: '2027',
        attendanceAutoResetJan1: false,
        attendanceStartDate: '2027-01-10',
      }),
    ).toBe('2027-01-10');
  });
});

describe('buildStudentBreakdown', () => {
  it('counts active students classwise, genderwise, and groupwise for grades 9 and 10', () => {
    const got = buildStudentBreakdown([
      { className: 'Class 10', gender: 'M', groupName: 'Science', status: 'A' },
      { className: 'Class 10', gender: 'Female', groupName: 'Humanities', status: 'A' },
      { className: 'Class 6', gender: 'boy', groupName: 'Science', status: 'A' },
      { className: 'Class 6', gender: 'F', status: 'A' },
      { className: 'Class 9', gender: 'Male', groupName: 'Science', status: 'A' },
      { className: 'Class 9', gender: 'Girl', groupName: 'Science', status: 'A' },
      { className: 'Class 9', gender: 'F', groupName: 'Commerce', status: 'A' },
      { className: 'Class 9', gender: '', groupName: '', status: 'A' },
      // Inactive/Pending/Left on TC should be excluded
      { className: 'Class 6', gender: 'M', status: 'I' },
    ]);

    expect(got.overall).toEqual({ total: 8, boys: 3, girls: 4, other: 1 });
    // Natural grade order: Class 6 before Class 9 before Class 10
    expect(got.classes.map((c) => c.className)).toEqual(['Class 6', 'Class 9', 'Class 10']);

    const c6 = got.classes[0];
    expect(c6.counts).toEqual({ total: 2, boys: 1, girls: 1, other: 0 });
    expect(c6.hasGroups).toBe(false);
    expect(c6.groups).toEqual([]);

    const c9 = got.classes[1];
    expect(c9.counts).toEqual({ total: 4, boys: 1, girls: 2, other: 1 });
    expect(c9.hasGroups).toBe(true);
    expect(c9.groups).toEqual([
      { groupName: 'Science', counts: { total: 2, boys: 1, girls: 1, other: 0 } },
      { groupName: 'Business Studies', counts: { total: 1, boys: 0, girls: 1, other: 0 } },
      { groupName: 'Unassigned', counts: { total: 1, boys: 0, girls: 0, other: 1 } },
    ]);

    const c10 = got.classes[2];
    expect(c10.counts).toEqual({ total: 2, boys: 1, girls: 1, other: 0 });
    expect(c10.hasGroups).toBe(true);
    expect(c10.groups.map((g) => g.groupName)).toEqual(['Science', 'Humanities']);
  });
});
