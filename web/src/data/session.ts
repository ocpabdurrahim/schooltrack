import { classNumberOf } from './promotion';
import type { Exam } from './exams';
import type { StructureRow } from './fees';
import type { StudentDetail } from './people';
import { type Entered, satAs } from './sitting';

/**
 * Year-end rollover helpers: planning the next academic session without altering
 * or deleting historical records.
 *
 * This file has a twin: android/.../data/Session.kt. Any change to year parsing,
 * class promotion ordering, fee copying, exam defaults, or historical cohort
 * reconstruction belongs in BOTH places with matching tests.
 */

export type PlannedExam = {
  examName: string;
  examYear: string;
  sortOrder: number;
  isFinal: boolean;
};

export type PlannedRate = Omit<StructureRow, 'id'>;

/**
 * Advances a session label by one academic year.
 *
 * Accepts either a single 4-digit year ("2026" -> "2027") or a hyphenated span
 * ("2026-2027" -> "2027-2028"). Anything else falls back to `fallbackYear`.
 */
export function nextSessionYear(current: string, fallbackYear = ''): string {
  const s = current.trim();
  if (!s) return fallbackYear;
  const single = /^(\d{4})$/.exec(s);
  if (single) return String(Number(single[1]) + 1);
  const span = /^(\d{4})\s*-\s*(\d{4})$/.exec(s);
  if (span) return `${Number(span[1]) + 1}-${Number(span[2]) + 1}`;
  return fallbackYear;
}

/**
 * Extracts a 4-digit fee/exam year from a school's `sessionLabel`.
 *
 * Accepts "2027" directly or takes the opening year of "2027-2028".
 */
export function normalizeSessionYear(
  sessionLabel: string | null | undefined,
  fallback: string,
): string {
  const s = (sessionLabel ?? '').trim();
  const single = /^(\d{4})$/.exec(s);
  if (single) return single[1];
  const span = /^(\d{4})\s*-\s*\d{4}$/.exec(s);
  if (span) return span[1];
  return fallback;
}

/**
 * Filters exams down to the active academic session (e.g. "2027"), keeping
 * previous sessions' exams exclusively in Archive rather than cluttering
 * current result/mark-sheet pickers.
 */
export function examsForActiveSession<T extends Pick<Exam, 'examYear'>>(
  exams: readonly T[],
  sessionLabel: string | null | undefined,
  fallbackYear = String(new Date().getFullYear()),
): T[] {
  const active = normalizeSessionYear(sessionLabel, fallbackYear);
  if (!active) return [...exams];
  return exams.filter((e) => {
    const ey = normalizeSessionYear(e.examYear, e.examYear.trim());
    return ey === active;
  });
}

/**
 * Selectable session years on fee collection and reporting screens.
 *
 * Always offers the previous year (arrears), calendar year, and next year (early
 * rollover at year end), plus the school's configured session year if distinct.
 */
export function sessionPickYears(
  currentYear: string,
  sessionLabel?: string | null,
): string[] {
  const cur = Number(currentYear);
  const base = Number.isFinite(cur) && cur > 0
    ? [String(cur - 1), String(cur), String(cur + 1)]
    : [currentYear];
  const fromSetting = normalizeSessionYear(sessionLabel, '');
  const set = new Set(base);
  if (fromSetting) set.add(fromSetting);
  return [...set].sort();
}

/**
 * Orders classes from the highest class number down to the lowest
 * (e.g. Class 10 -> Class 9 -> ... -> Class 6).
 *
 * Promoting top-down ensures each class moves into a higher room that has
 * already been cleared, instead of colliding with students still waiting there.
 */
export function topDownPromotionOrder<T extends { className: string; section: string }>(
  classes: readonly T[],
): T[] {
  return [...classes].sort((a, b) => {
    const na = classNumberOf(a.className) ?? -1;
    const nb = classNumberOf(b.className) ?? -1;
    if (nb !== na) return nb - na;
    return a.className.localeCompare(b.className) || a.section.localeCompare(b.section);
  });
}

/**
 * Fee card rows from `fromYear` that do not yet exist in `toYear`.
 *
 * Leaves every existing `toYear` row untouched so already-adjusted rates are
 * never overwritten, and leaves `fromYear` completely unaltered.
 */
export function ratesToCopy(
  existing: readonly StructureRow[],
  fromYear: string,
  toYear: string,
): PlannedRate[] {
  const src = fromYear.trim();
  const dst = toYear.trim();
  if (!src || !dst || src === dst) return [];

  const alreadySet = new Set(
    existing
      .filter((r) => r.sessionYear === dst)
      .map((r) => `${r.feeHeadId}\u0000${r.className}`),
  );

  return existing
    .filter((r) => r.sessionYear === src && !alreadySet.has(`${r.feeHeadId}\u0000${r.className}`))
    .map((r) => ({
      feeHeadId: r.feeHeadId,
      className: r.className,
      sessionYear: dst,
      amount: r.amount,
    }));
}

/**
 * Standard exam terms to create for a new academic year if missing.
 *
 * Skips creating a Half Yearly exam if the target year already has one matching
 * "half", and skips Annual if any exam in that year already marks `isFinal` or
 * mentions "annual" / "final".
 */
export function defaultSessionExams(
  targetYear: string,
  existing: readonly Pick<Exam, 'examName' | 'examYear' | 'isFinal'>[],
): PlannedExam[] {
  const year = targetYear.trim();
  if (!year) return [];

  const inYear = existing.filter((e) => e.examYear.trim() === year);
  const hasHalf = inYear.some((e) => /half/i.test(e.examName));
  const hasAnnual = inYear.some(
    (e) => e.isFinal || /annual|final/i.test(e.examName),
  );

  const out: PlannedExam[] = [];
  if (!hasHalf) {
    out.push({
      examName: `Half Yearly ${year}`,
      examYear: year,
      sortOrder: 1,
      isFinal: false,
    });
  }
  if (!hasAnnual) {
    out.push({
      examName: `Annual ${year}`,
      examYear: year,
      sortOrder: 2,
      isFinal: true,
    });
  }
  return out;
}

/**
 * Returns a copy of `student` carrying the historical class and roll number
 * where `marks` were sat (matched against `classes`), leaving `student`
 * unchanged when the marks record no sitting class.
 */
export function studentAsSat(
  student: StudentDetail,
  marks: readonly Entered[],
  classes: readonly { classId: string; className: string; section: string }[],
): StudentDetail {
  const sat = satAs(marks);
  if (!sat) return student;
  const cls = classes.find((c) => c.classId === sat.classId);
  if (!cls) return { ...student, classId: sat.classId, rollNo: sat.rollNo };
  return {
    ...student,
    classId: cls.classId,
    className: cls.className,
    section: cls.section,
    rollNo: sat.rollNo,
  };
}

/**
 * Reconstructs the student cohort who sat an exam in `classInfo`, preserving
 * their exam-time roll number and class label even after they promote or leave.
 *
 * If most marked students are no longer in `roster`, the class has already rolled
 * over to a newer batch, so unmarked students from the new `roster` are NOT
 * mixed into last year's tabulation sheet.
 */
export function historicalCohort(
  roster: readonly StudentDetail[],
  marks: readonly (Entered & { studentId: string })[],
  fetched: ReadonlyMap<string, StudentDetail>,
  classInfo: { classId: string; className: string; section: string },
): StudentDetail[] {
  if (marks.length === 0) return [...roster];

  const byMark = new Map<string, (Entered & { studentId: string })[]>();
  for (const m of marks) {
    const list = byMark.get(m.studentId);
    if (list) list.push(m);
    else byMark.set(m.studentId, [m]);
  }

  const rosterById = new Map(roster.map((s) => [s.studentId, s]));
  let stillHere = 0;
  let movedOut = 0;
  const result: StudentDetail[] = [];
  const seen = new Set<string>();

  for (const [studentId, studentMarks] of byMark) {
    const inRoster = rosterById.get(studentId);
    if (inRoster) stillHere += 1;
    else movedOut += 1;

    const student = inRoster ?? fetched.get(studentId);
    if (!student) continue;

    const sat = satAs(studentMarks);
    result.push({
      ...student,
      classId: classInfo.classId,
      className: classInfo.className,
      section: classInfo.section,
      rollNo: sat?.rollNo ?? student.rollNo,
    });
    seen.add(studentId);
  }

  // Same session: also include unmarked active students currently in the class.
  if (movedOut <= stillHere) {
    for (const s of roster) {
      if (!seen.has(s.studentId)) result.push(s);
    }
  }

  return result.sort(
    (a, b) => a.rollNo - b.rollNo || a.fullName.localeCompare(b.fullName),
  );
}
