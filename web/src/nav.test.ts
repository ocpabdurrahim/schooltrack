import { describe, expect, it } from 'vitest';
import type { Access, Role } from './auth';
import { SLACK, activeItem, covers, menuFor, shouldCollapse } from './nav';

const staffAs = (role: Role): Access =>
  ({ kind: 'staff', role, name: role, email: `${role}@test.local`, teaches: [] });
const GUARDIAN: Access = { kind: 'guardian', name: 'Parent', email: 'p@test.local', studentIds: ['76'] };
const NONE: Access = { kind: 'none', email: 'nobody@test.local' };

const labels = (access: Access) => menuFor(access).map((g) => g.label);
const items = (access: Access, group: string) =>
  menuFor(access).find((g) => g.label === group)?.items.map((i) => i.label) ?? [];

describe('who sees which menus', () => {
  it('gives an administrator everything', () => {
    expect(labels(staffAs('ADMIN')))
      .toEqual(['Students', 'Attendance', 'Exams', 'Results', 'Archive', 'Fees', 'Finance', 'Setup']);
    expect(items(staffAs('ADMIN'), 'Archive'))
      .toEqual(['Students info', 'Results info', 'Attendance info', 'Fee info']);
  });

  it('lets only an administrator move a class up', () => {
    // It rewrites every child's class and roll number. A teacher entering
    // marks has no business with it.
    expect(items(staffAs('ADMIN'), 'Results')).toContain('Move a class up');
    expect(items(staffAs('TEACHER'), 'Results')).not.toContain('Move a class up');
  });

  it('gives a teacher no money and no setup at all', () => {
    // Not an empty Fees menu — no Fees menu. A teacher cannot read a payment,
    // so every item in it would refuse.
    expect(labels(staffAs('TEACHER')))
      .toEqual(['Students', 'Attendance', 'Exams', 'Results', 'Archive']);
    expect(items(staffAs('TEACHER'), 'Archive'))
      .toEqual(['Students info', 'Results info', 'Attendance info']);
    expect(items(staffAs('TEACHER'), 'Students')).toEqual(['All students', 'Subjects', 'Class routine']);
    expect(items(staffAs('TEACHER'), 'Attendance')).not.toContain('Holidays');
    expect(items(staffAs('TEACHER'), 'Exams'))
      .toEqual(['Enter marks', 'Quick entry', 'Scan a mark sheet', 'Mark form', 'Seat plan']);
    expect(items(staffAs('TEACHER'), 'Results'))
      .toEqual(['Result sheets', 'Mark sheets', 'Progress report']);
  });

  it('gives the accounts user the money screens but not the records', () => {
    expect(labels(staffAs('ACCOUNTS')))
      .toEqual(['Students', 'Attendance', 'Exams', 'Results', 'Archive', 'Fees', 'Finance']);
    expect(items(staffAs('ACCOUNTS'), 'Archive'))
      .toEqual(['Students info', 'Results info', 'Attendance info', 'Fee info']);
    expect(items(staffAs('ACCOUNTS'), 'Fees')).toEqual(['Collect a fee', 'Receipts', 'Dues', 'Category report', 'Student report']);
    expect(items(staffAs('ACCOUNTS'), 'Finance')).toEqual(['Expenses', 'Income and expense']);
    expect(items(staffAs('ACCOUNTS'), 'Students')).toEqual(['All students', 'Subjects', 'Class routine']);
    // Correcting a whole section is a records job, and /students is closed to
    // writing for ACCOUNTS: offering the page would only earn a refusal.
    expect(items(staffAs('ACCOUNTS'), 'Students')).not.toContain('Edit multiple students');
    expect(items(staffAs('TEACHER'), 'Students')).not.toContain('Edit multiple students');
  });

  it('gives the office the student records but no money', () => {
    // Setup appears for TWO items. The office prints the staff cards, and
    // the rules let it read the staff register and the staff photographs;
    // it also works the course signup queue, which is ringing strangers
    // about a place -- office work, and the same ADMIN-or-OFFICE pair the
    // courseSignups rule allows. It still cannot edit the staff register,
    // change a class, touch a salary, or alter the courses themselves.
    expect(labels(staffAs('OFFICE')))
      .toEqual(['Students', 'Attendance', 'Exams', 'Results', 'Archive', 'Setup']);
    expect(items(staffAs('OFFICE'), 'Archive'))
      .toEqual(['Students info', 'Results info', 'Attendance info']);
    expect(items(staffAs('OFFICE'), 'Students'))
      .toEqual(['All students', 'Add a student', 'Add many students',
        'Edit multiple students', 'ID cards', 'Certificates', 'Subjects', 'Class routine']);
    expect(items(staffAs('OFFICE'), 'Setup')).toEqual(['Staff ID cards', 'Course signups']);
    expect(items(staffAs('OFFICE'), 'Finance')).toEqual([]);
  });

  it('keeps staff cards away from a teacher and the accounts user', () => {
    expect(labels(staffAs('TEACHER'))).not.toContain('Setup');
    expect(items(staffAs('ACCOUNTS'), 'Setup')).toEqual([]);
  });

  it('marks the staff CARD page active, not the staff register above it', () => {
    // '/staff' covers '/staff/id-cards' too; the longest match must win or
    // the menu highlights the wrong row.
    const found = activeItem(menuFor(staffAs('ADMIN')), '/staff/id-cards');
    expect(found?.item.label).toBe('Staff ID cards');
  });

  it('gives a class teacher add-student and fee collection menus without finance or setup', () => {
    expect(labels(staffAs('CLASS_TEACHER')))
      .toEqual(['Students', 'Attendance', 'Exams', 'Results', 'Archive', 'Fees']);
    expect(items(staffAs('CLASS_TEACHER'), 'Students'))
      .toEqual(['All students', 'Add a student', 'Add many students', 'Subjects', 'Class routine']);
    expect(items(staffAs('CLASS_TEACHER'), 'Fees'))
      .toEqual(['Collect a fee', 'Receipts', 'Dues']);
    expect(labels(staffAs('CLASS_TEACHER'))).not.toContain('Finance');
    expect(labels(staffAs('CLASS_TEACHER'))).not.toContain('Setup');
  });

  it('gives a guardian and an unknown account no menus whatsoever', () => {
    expect(menuFor(GUARDIAN)).toEqual([]);
    expect(menuFor(NONE)).toEqual([]);
  });
});

describe('who may back the school up', () => {
  it('is an administrator and nobody else', () => {
    // The backup reads EVERY collection in one go -- members, guardians,
    // every payment -- so it is the one screen that sees all of it at once.
    // The office role can reach Setup for course signups, which is exactly
    // why this needs asserting rather than assuming.
    expect(items(staffAs('ADMIN'), 'Setup')).toContain('Backup');
    for (const role of ['ACCOUNTS', 'OFFICE', 'TEACHER'] as Role[]) {
      expect(items(staffAs(role), 'Setup')).not.toContain('Backup');
    }
    expect(items(GUARDIAN, 'Setup')).not.toContain('Backup');
    expect(items(NONE, 'Setup')).not.toContain('Backup');
  });
});

describe('covers', () => {
  it('matches a path on a boundary, never halfway through a word', () => {
    expect(covers('/students', '/students')).toBe(true);
    expect(covers('/students', '/students/76')).toBe(true);
    expect(covers('/students', '/students-archive')).toBe(false);
  });

  it('matches Home only exactly', () => {
    expect(covers('/', '/')).toBe(true);
    expect(covers('/', '/students')).toBe(false);
  });
});

describe('activeItem', () => {
  const menu = menuFor(staffAs('ADMIN'));

  it('lights up the entry a deep page belongs to', () => {
    // the receipt a collection opens is still Receipts, not Collect a fee
    expect(activeItem(menu, '/fees/receipts/RCPT-000001')?.item.label).toBe('Receipts');
    expect(activeItem(menu, '/students/76')?.item.label).toBe('All students');
    expect(activeItem(menu, '/payroll/payslip/abc')?.item.label).toBe('Salary structure');
  });

  it('prefers the longest match, so a child route beats its parent', () => {
    expect(activeItem(menu, '/students/new')?.item.label).toBe('Add a student');
    expect(activeItem(menu, '/attendance/monthly')?.item.label).toBe('Monthly sheet');
    expect(activeItem(menu, '/attendance')?.item.label).toBe("Today's register");
    expect(activeItem(menu, '/exams/routine')?.item.label).toBe('Exam routine');
    expect(activeItem(menu, '/exams')?.item.label).toBe('Exams and subjects');
    // The two menus share prefixes, so the longest match has to decide:
    // /marks/sheets is Results, not Enter marks; /results/progress is the
    // progress report, not the result sheets it sits under.
    expect(activeItem(menu, '/marks/sheets')?.group.label).toBe('Results');
    expect(activeItem(menu, '/marks')?.group.label).toBe('Exams');
    expect(activeItem(menu, '/results/progress')?.item.label).toBe('Progress report');
    expect(activeItem(menu, '/results')?.item.label).toBe('Result sheets');
  });

  it('names the menu a page sits under, which is what the bar highlights', () => {
    expect(activeItem(menu, '/fees/dues')?.group.label).toBe('Fees');
    expect(activeItem(menu, '/reports/income-expense')?.group.label).toBe('Finance');
  });

  it('is null for a page outside the menu', () => {
    expect(activeItem(menu, '/')).toBeNull();
    expect(activeItem(menu, '/report/half-yearly-2026/76')).toBeNull();
  });
});

describe('whether the bar fits on one line', () => {
  it('leaves it whole when there is room', () => {
    expect(shouldCollapse(900, 1200, false)).toBe(false);
  });

  it('collapses it when the menus are wider than the bar', () => {
    // The bug itself: an administrator's seven menus needed about 1155px and
    // were drawn into 1009px, so the whole page scrolled sideways.
    expect(shouldCollapse(1155, 1009, false)).toBe(true);
  });

  it('collapses on exactly one pixel short, because one pixel still scrolls', () => {
    expect(shouldCollapse(1000, 999, false)).toBe(true);
    expect(shouldCollapse(1000, 1000, false)).toBe(false);
  });

  it('will not spring open the moment it fits again', () => {
    // Collapsing frees the width the menu took. Re-expanding on a bare fit
    // would make the bar too narrow, which collapses it, which makes it fit:
    // a bar that flickers forever at one window size. Room to spare is
    // required to come back out, so the two thresholds cannot meet.
    expect(shouldCollapse(1000, 1000, true)).toBe(true);
    expect(shouldCollapse(1000, 1000 + SLACK - 1, true)).toBe(true);
    expect(shouldCollapse(1000, 1000 + SLACK, true)).toBe(false);
  });

  it('shows the bar whole when nothing has been measured yet', () => {
    // A first paint, or a bar that is not on screen: collapsing a bar that
    // may well fit is the worse guess of the two.
    expect(shouldCollapse(0, 1200, false)).toBe(false);
    expect(shouldCollapse(1155, 0, false)).toBe(false);
    expect(shouldCollapse(0, 0, true)).toBe(false);
  });
});
