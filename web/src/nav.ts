import type { Access } from './auth';
import { isAdminRole } from './data/roles';

/**
 * What the navigation contains.
 *
 * Kept as data, apart from the component that draws it, for two reasons: the
 * role filtering is the same rule the routes enforce and is worth testing
 * directly, and a flat list of twenty-five links had no structure to test at
 * all — it just grew until it scrolled off the side of the screen.
 *
 * A group with nothing in it for this person is not rendered. That is how a
 * teacher's bar ends up with four menus rather than seven empty ones.
 */

export type Need = 'staff' | 'admin' | 'money' | 'feeCollect' | 'records' | 'classOrRecords';

export type NavItem = {
  label: string;
  to: string;
  needs: Need;
  /** A line under the label in the menu, where the label alone is not enough. */
  hint?: string;
};

export type NavGroup = { label: string; items: NavItem[] };

export const HOME = { label: 'Home', to: '/' };

const ALL: NavGroup[] = [
  {
    label: 'Students',
    items: [
      { label: 'All students', to: '/students', needs: 'staff', hint: 'search by name, roll or class' },
      { label: 'Add a student', to: '/students/new', needs: 'classOrRecords' },
      { label: 'Add many students', to: '/students/batch', needs: 'classOrRecords',
        hint: 'a form like a spreadsheet, a row each' },
      { label: 'Edit multiple students', to: '/students/bulk', needs: 'records',
        hint: 'the stored records in a form, with the columns you pick' },
      { label: 'ID cards', to: '/id-cards', needs: 'records', hint: 'printed sheet, with the QR code' },
      { label: 'Certificates', to: '/certificates', needs: 'records', hint: 'testimonial, transfer, character' },
      { label: 'Subjects', to: '/subjects', needs: 'staff', hint: 'syllabus, codes, mark parts and teachers' },
      { label: 'Class routine', to: '/routine', needs: 'staff', hint: 'weekly period timetable by section and teacher' },
    ],
  },
  {
    label: 'Attendance',
    items: [
      { label: "Today's register", to: '/attendance', needs: 'staff' },
      { label: 'Scan ID cards', to: '/scan', needs: 'staff', hint: 'at the gate' },
      { label: 'Monthly sheet', to: '/attendance/monthly', needs: 'staff' },
      { label: 'Low attendance', to: '/attendance/low', needs: 'staff' },
      { label: 'Holidays', to: '/attendance/holidays', needs: 'admin', hint: 'the calendar every percentage counts from' },
    ],
  },
  /*
    Two menus, not one. Setting an exam up and running it is one job, done
    once a term by whoever is organising it; reading what came out of it is
    another, done over and over by everybody. Ten items in a single Exams
    menu made the second lot hunt past the first.
  */
  {
    label: 'Exams',
    items: [
      { label: 'Enter marks', to: '/marks', needs: 'staff', hint: 'one subject, whole section' },
      { label: 'Quick entry', to: '/marks/quick', needs: 'staff',
        hint: 'roll after roll, or one whole marksheet' },
      { label: 'Scan a mark sheet', to: '/marks/scan', needs: 'staff',
        hint: 'photograph the filled-in paper form' },
      { label: 'Mark form', to: '/marks/form', needs: 'staff',
        hint: 'the paper form, printed with the marks in it' },
      { label: 'Seat plan', to: '/exams/seat-plan', needs: 'staff' },
      { label: 'Admit cards', to: '/exams/admit-cards', needs: 'records' },
      { label: 'Exam routine', to: '/exams/routine', needs: 'admin' },
      { label: 'Exams and subjects', to: '/exams', needs: 'admin',
        hint: 'the papers, their parts and pass marks' },
    ],
  },
  {
    label: 'Results',
    items: [
      { label: 'Result sheets', to: '/results', needs: 'staff',
        hint: 'tabulation, merit list, noticeboard' },
      { label: 'Mark sheets', to: '/marks/sheets', needs: 'staff',
        hint: 'one per student, detailed or brief' },
      { label: 'Progress report', to: '/results/progress', needs: 'staff',
        hint: 'two exams side by side, one per student' },
      { label: 'Move a class up', to: '/promote', needs: 'admin',
        hint: "merit list becomes next year's roll numbers" },
    ],
  },
  {
    label: 'Fees',
    items: [
      { label: 'Collect a fee', to: '/fees/collect', needs: 'feeCollect' },
      { label: 'Receipts', to: '/fees/receipts', needs: 'feeCollect', hint: "a day's collection" },
      { label: 'Dues', to: '/fees/dues', needs: 'feeCollect' },
      { label: 'Category report', to: '/fees/category-report', needs: 'money',
        hint: 'collection breakdown by fee head' },
      { label: 'Student report', to: '/fees/student-report', needs: 'money',
        hint: 'collection and due per student' },
      { label: 'Fee setup', to: '/fees/setup', needs: 'admin', hint: 'heads and what each class pays' },
    ],
  },
  {
    label: 'Finance',
    items: [
      { label: 'Expenses', to: '/expenses', needs: 'money' },
      { label: 'Income and expense', to: '/reports/income-expense', needs: 'money', hint: 'month by month' },
      { label: 'Pay salary', to: '/payroll/pay', needs: 'admin' },
      { label: 'Salary register', to: '/payroll/register', needs: 'admin' },
      { label: 'Salary structure', to: '/payroll', needs: 'admin', hint: 'scale, increments, deductions' },
    ],
  },
  {
    label: 'Setup',
    items: [
      { label: 'Classes and sections', to: '/classes', needs: 'admin' },
      { label: 'Staff', to: '/staff', needs: 'admin' },
      { label: 'Staff ID cards', to: '/staff/id-cards', needs: 'records',
        hint: 'printed sheet, with the QR code' },
      { label: 'Who can sign in', to: '/users', needs: 'admin', hint: 'staff roles and guardians' },
      { label: 'Manage notices', to: '/setup/notices', needs: 'admin',
        hint: 'notices and events on the public page' },
      { label: 'The public page', to: '/noticeboard', needs: 'admin',
        hint: 'notices, events, routines and results, with no sign-in' },
      { label: 'Courses', to: '/courses', needs: 'admin',
        hint: 'what the public page offers, and its batches' },
      { label: 'Course signups', to: '/signups', needs: 'records',
        hint: 'people who asked for a place' },
      { label: 'School setup', to: '/setup', needs: 'admin', hint: 'name, session, weekend' },
      { label: 'New session', to: '/setup/new-session', needs: 'admin',
        hint: 'start next year, copy rates, move classes up' },
      { label: 'Backup', to: '/setup/backup', needs: 'admin',
        hint: 'the whole school as one Excel file' },
    ],
  },
  {
    label: 'Archive',
    items: [
      { label: 'Students info', to: '/archive/students', needs: 'staff',
        hint: 'rosters, rolls and status for one session only' },
      { label: 'Results info', to: '/archive/results', needs: 'staff',
        hint: 'tabulation, merit list and result sheets for that session' },
      { label: 'Attendance info', to: '/archive/attendance', needs: 'staff',
        hint: 'presence and absence for that session year' },
      { label: 'Fee info', to: '/archive/fees', needs: 'money',
        hint: 'collection, categories, dues and receipts for that session' },
    ],
  },
];

/**
 * Should the bar collapse behind the Menu button?
 *
 * BECAUSE IT DOES NOT FIT — not because the screen is under some number.
 * There was a media query at 900px here, and it was right when the bar had
 * four menus. Menus were added, nobody moved the number, and from 900px to
 * about 1155px the full bar was drawn in a space too small to hold it, so
 * the whole PAGE scrolled sideways on every screen in the app. A width in a
 * stylesheet cannot know how many menus a role is given, how long their
 * labels are, or what the reader has done to their font size. Measuring can.
 *
 * `needed` and `available` come from the bar itself (see Nav.tsx).
 *
 * SLACK is hysteresis, and it is not decoration. Collapsing frees the width
 * the menu took, which can make the bar fit, which would expand it, which
 * makes it too narrow again: a bar that flickers forever at one exact window
 * size. Re-expanding demands room to spare, so the two thresholds differ and
 * the loop cannot close.
 */
export const SLACK = 12;

export function shouldCollapse(
  needed: number, available: number, collapsedNow: boolean,
): boolean {
  // Nothing measured yet (a hidden bar, a first paint): show it whole rather
  // than collapse a bar that may well fit. The measurement follows in a tick.
  if (needed <= 0 || available <= 0) return false;
  return collapsedNow ? available < needed + SLACK : available < needed;
}

/** The same rules the route guards use — written once, read by both. */
export function allows(access: Access, needs: Need): boolean {
  if (access.kind !== 'staff') return false;
  switch (needs) {
    case 'staff': return true;
    case 'admin': return isAdminRole(access.role);
    // a teacher cannot read a payment at all, so the screen would only refuse
    case 'money': return isAdminRole(access.role) || access.role === 'ACCOUNTS';
    case 'feeCollect':
      return isAdminRole(access.role) || access.role === 'ACCOUNTS' || access.role === 'CLASS_TEACHER';
    // student records are the office's work school-wide; a class teacher
    // may add and edit students of their own assigned class
    case 'records': return isAdminRole(access.role) || access.role === 'OFFICE';
    case 'classOrRecords':
      return isAdminRole(access.role) || access.role === 'OFFICE' || access.role === 'CLASS_TEACHER';
  }
}

export function menuFor(access: Access): NavGroup[] {
  return ALL
    .map((g) => ({ ...g, items: g.items.filter((i) => allows(access, i.needs)) }))
    .filter((g) => g.items.length > 0);
}

/**
 * Whether a path is inside a menu entry.
 *
 * Prefix matching on a path BOUNDARY, never a bare startsWith: '/students'
 * must not light up for a route like '/students-archive', and a receipt at
 * '/fees/receipts/RCPT-000001' must light up Receipts.
 */
export function covers(to: string, pathname: string): boolean {
  if (to === '/') return pathname === '/';
  return pathname === to || pathname.startsWith(`${to}/`);
}

/**
 * The entry a path belongs to — the LONGEST match wins, so '/students/new'
 * is "Add a student" rather than "All students", which both cover it.
 */
export function activeItem(groups: NavGroup[], pathname: string): { group: NavGroup; item: NavItem } | null {
  let best: { group: NavGroup; item: NavItem } | null = null;
  for (const group of groups) {
    for (const item of group.items) {
      if (covers(item.to, pathname) && (best === null || item.to.length > best.item.to.length)) {
        best = { group, item };
      }
    }
  }
  return best;
}
