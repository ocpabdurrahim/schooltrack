import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PERIODS,
  activeWeekDays,
  findRoutineConflicts,
  teacherTimetable,
  withClassSlot,
  withoutClassSlot,
  type ClassRoutineDoc,
  type ClassRoutineSlot,
} from './classroutine';

describe('classroutine helpers', () => {
  const slot = (over: Partial<ClassRoutineSlot> = {}): ClassRoutineSlot => ({
    day: 'SUN',
    periodNo: 1,
    classId: 'c6a',
    subjectId: 'BAN1',
    subjectName: 'Bangla 1st Paper',
    teacherEmail: 'akram@school.org',
    teacherName: 'Akram Hossain',
    room: '101',
    ...over,
  });

  it('derives open school days excluding configured weekend days', () => {
    expect(activeWeekDays(['FRI', 'SAT'])).toEqual(['SUN', 'MON', 'TUE', 'WED', 'THU']);
    expect(activeWeekDays(['SUN'])).toEqual(['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']);
    expect(activeWeekDays(['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'])).toEqual([
      'SUN', 'MON', 'TUE', 'WED', 'THU',
    ]);
  });

  it('replaces existing slot in same day, period, and section cleanly', () => {
    let doc: ClassRoutineDoc = { periods: DEFAULT_PERIODS, slots: [] };
    doc = withClassSlot(doc, slot());
    doc = withClassSlot(doc, slot({ subjectId: 'ENG1', subjectName: 'English 1st Paper' }));
    expect(doc.slots).toHaveLength(1);
    expect(doc.slots[0].subjectId).toBe('ENG1');

    doc = withoutClassSlot(doc, 'SUN', 1, 'c6a');
    expect(doc.slots).toHaveLength(0);
  });

  it('detects teacher and room clashes across different sections at same day & period', () => {
    const existing = [
      slot({
        day: 'MON', periodNo: 2, classId: 'c7a',
        teacherEmail: 'akram@school.org', teacherName: 'Akram Hossain', room: '201',
      }),
    ];

    // Clash on both teacher and room in a different section
    const clashes = findRoutineConflicts(
      existing,
      slot({
        day: 'MON', periodNo: 2, classId: 'c8a',
        teacherEmail: 'AKRAM@school.org', teacherName: 'Akram Hossain', room: '201',
      }),
      (id) => (id === 'c7a' ? 'Class 7 - A' : id),
    );
    expect(clashes).toHaveLength(2);
    expect(clashes[0]).toContain('Class 7 - A');
    expect(clashes[1]).toContain('Room 201');

    // Editing same cell (same classId) does not self-clash
    expect(
      findRoutineConflicts(
        existing,
        slot({ day: 'MON', periodNo: 2, classId: 'c7a', teacherEmail: 'akram@school.org', room: '201' }),
      ),
    ).toEqual([]);
  });

  it('filters and orders a teacher timetable across sections', () => {
    const slots = [
      slot({ day: 'TUE', periodNo: 3, classId: 'c8a', teacherEmail: 'other@school.org' }),
      slot({ day: 'TUE', periodNo: 2, classId: 'c7a', teacherEmail: 'akram@school.org' }),
      slot({ day: 'SUN', periodNo: 1, classId: 'c6a', teacherEmail: 'Akram@school.org' }),
    ];
    const mine = teacherTimetable(slots, 'akram@school.org');
    expect(mine.map((s) => `${s.day}:${s.periodNo}:${s.classId}`)).toEqual([
      'SUN:1:c6a',
      'TUE:2:c7a',
    ]);
  });
});
