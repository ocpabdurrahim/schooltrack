/**
 * The columns of a tabulation sheet for a section whose students do not all
 * sit the same subjects.
 *
 * A Science student and a Humanities student in the same Class 9 share four
 * papers and differ on five. One column per subject gives sixteen columns of
 * which each student uses ten, and the rest are dots — a sheet that is mostly
 * holes and too wide for the page.
 *
 * So the columns that differ become SLOTS. Every student has one religion
 * paper, four group papers and at most one 4th subject, so those get a fixed
 * number of columns and each student's own subjects fill them, named in the
 * cell. Ten columns, no holes, and a Science row and a Humanities row can be
 * read side by side.
 *
 * This file has a twin: android/.../data/TabSheet.kt.
 */

import type { SubjectGrade, SubjectMark, Tabulation } from './grading';
import { classUsesStreams } from './groups';
import { type MeritKey, compareMerit } from './merit';
import { UNRANKED, subjectRank } from './subjectorder';

/** A graded unit as the tabulation holds it. */
export type Cell = SubjectMark & SubjectGrade;

export type Slotted = {
  /** The subjects everybody in the section sits, in the school's order. */
  common: Cell[];
  /** Whichever religion paper this student sits. Null if none applies. */
  religion: Cell | null;
  /** This student's own group papers, in order. */
  group: Cell[];
  /** The 4th subject, if the student has one. */
  optional: Cell | null;
};

const isReligion = (c: Cell) => (c.religions ?? []).length > 0;
const isGroup = (c: Cell) => !c.isOptional && (c.groupNames ?? []).length > 0;

/** One student's units, sorted into the sheet's slots. */
export function slot(t: Tabulation, className?: string | null): Slotted {
  const cells = t.subjects as Cell[];
  const allowGroupSlots = classUsesStreams(className);
  const groupPaper = (c: Cell) => allowGroupSlots && isGroup(c);
  return {
    common: cells.filter((c) => !c.isOptional && !isReligion(c) && !groupPaper(c)),
    religion: cells.find(isReligion) ?? null,
    group: cells.filter(groupPaper),
    optional: cells.find((c) => c.isOptional) ?? null,
  };
}

export type Layout = {
  /** Column headings for the shared subjects, in order. */
  common: { subjectId: string; subjectName: string }[];
  /**
   * One entry per group column, naming every subject that turns up in it on
   * this sheet — Physics for the Science rows, Civics for the Humanities
   * ones. The heading is those names shortened and joined, so the column says
   * what it holds instead of saying "Grp 1".
   */
  groupSlots: string[][];
  /** The religion papers on this sheet, and the 4th subjects. Empty: none. */
  religion: string[];
  optional: string[];
  /**
   * Where the religion column goes: how many of the common columns come
   * before it.
   *
   * It is not a column for the end of the sheet. Religion is the sixth
   * subject of the school's order, after Mathematics and before ICT, and the
   * sheet reads in that order like every other screen — see subjectorder.ts.
   * Only the group columns and the 4th subject are gathered at the right,
   * because those are as many columns as the widest stream needs.
   */
  religionAt: number;
};

/** Adds a name to a slot's list, keeping the order it was first seen in. */
function note(into: string[], name?: string) {
  if (name && !into.includes(name)) into.push(name);
}

/**
 * The stream this student's group papers agree on, or null if they agree on
 * none.
 *
 * Not read from the student — it is read from the papers they sit, because
 * that is what the sheet has to lay out. A Science student's four papers are
 * all Science; a Humanities student's four are all Humanities. A student
 * with NO stream recorded is excluded by nothing (see excludedBy in
 * exams.ts, where a missing field means "not known yet" rather than "does
 * not match"), so they sit every group paper there is and their papers agree
 * on nothing at all.
 */
export function streamOf(group: readonly Cell[]): string | null {
  if (group.length === 0) return null;
  let shared: string[] | null = null;
  for (const c of group) {
    const names = c.groupNames ?? [];
    shared = shared === null ? [...names] : shared.filter((n) => names.includes(n));
  }
  return shared && shared.length ? shared[0] : null;
}

/**
 * The sheet's shape, from the students actually on it.
 *
 * Nothing is assumed about how many group papers a stream has: the sheet is
 * as wide as the widest student needs and no wider, so a section that has not
 * been streamed yet simply has no group columns at all.
 */
export function layout(results: Tabulation[], className?: string | null): Layout {
  const common: { subjectId: string; subjectName: string }[] = [];
  const seen = new Set<string>();
  const groupSlots: string[][] = [];
  const religion: string[] = [];
  const optional: string[] = [];
  // Kept to be ranked, not to be shown: every religion paper sits in the one
  // slot, so the first one found places the column for all of them.
  let relCell: Cell | null = null;

  /**
   * WHO DECIDES HOW MANY GROUP COLUMNS THERE ARE: the students who have a
   * stream, and only them.
   *
   * One student with no stream recorded sits every group paper in the
   * school — eleven of them here, where a stream sits four. Left to set the
   * width, that single student gave the sheet seven extra columns, each one
   * holding a subject already paired into one of the four real ones, and
   * pushed the whole thing off the page.
   *
   * The slots exist to line PARALLEL papers up across streams: Physics above
   * History above Accounting, one column. A student with no stream has no
   * parallel papers — they have everybody's — so they do not get a say in
   * how many columns that takes.
   *
   * Unless nobody has a stream at all. A class that has not been streamed
   * still sits its group papers and still needs somewhere to show them, so
   * then every student counts, as before.
   */
  const streamed = results.filter((t) => streamOf(slot(t, className).group) !== null);
  const setsTheWidth = streamed.length ? streamed : results;

  for (const t of results) {
    const s = slot(t, className);
    relCell = relCell ?? s.religion;
    for (const c of s.common) {
      if (seen.has(c.subjectId)) continue;
      seen.add(c.subjectId);
      common.push({ subjectId: c.subjectId, subjectName: c.subjectName });
    }
    note(religion, s.religion?.subjectName);
    note(optional, s.optional?.subjectName);
  }

  for (const t of setsTheWidth) {
    if (streamed.length) {
      slot(t, className).group.forEach((c, i) => {
        while (groupSlots.length <= i) groupSlots.push([]);
        note(groupSlots[i], c.subjectName);
      });
    }
  }

  if (streamed.length === 0) {
    const byStream = new Map<string, string[]>();
    for (const t of results) {
      for (const c of slot(t, className).group) {
        const groups = c.groupNames ?? [];
        for (const g of groups) {
          const list = byStream.get(g) ?? [];
          if (!list.includes(c.subjectName)) list.push(c.subjectName);
          byStream.set(g, list);
        }
      }
    }
    for (const papers of byStream.values()) {
      papers.forEach((name, i) => {
        while (groupSlots.length <= i) groupSlots.push([]);
        note(groupSlots[i], name);
      });
    }
  }

  // A common subject the order has never heard of counts as coming after the
  // religion paper, which is where it sits everywhere else in the app.
  const relRank = relCell ? subjectRank(relCell) : UNRANKED;
  const religionAt = common.filter((c) => subjectRank(c) < relRank).length;

  return { common, groupSlots, religion, optional, religionAt };
}

/**
 * Picks the student's cell for a group slot column by matching against the
 * slot's subject names (preferring a marked/absent paper when an unstreamed
 * student sits papers from multiple streams).
 */
export function groupCellForSlot(
  group: readonly Cell[],
  slotNames: readonly string[],
): Cell | undefined {
  const candidates = group.filter((c) => slotNames.includes(c.subjectName));
  if (candidates.length === 0) return undefined;
  if (candidates.length === 1) return candidates[0];
  return candidates.find(
    (c) =>
      c.total !== null ||
      c.absent ||
      (c.parts != null && Object.values(c.parts).some((v) => v !== null)),
  );
}

export type TabulationSort = 'roll' | 'merit';

/**
 * True when at least one subject (or paper part) on the student's tabulation
 * has a recorded mark or explicit absence. False only when none of their
 * subjects have been marked at all.
 */
export function hasAnySubjectMarked(t: Tabulation): boolean {
  return t.subjects.some(
    (s) =>
      s.total !== null ||
      s.absent ||
      (s.parts != null && Object.values(s.parts).some((v) => v !== null)),
  );
}

/**
 * True when a student has no non-absent mark recorded in any subject (either
 * every subject was left unmarked or every marked subject is absent).
 */
export function isAbsentFromExam(t: Tabulation): boolean {
  if (t.subjects.length === 0) return true;
  return !t.subjects.some(
    (s) =>
      !s.absent && (
        s.total !== null ||
        (s.parts != null && Object.values(s.parts).some((v) => v !== null))
      ),
  );
}

/**
 * Filters and orders rows for display on the Tabulation sheet.
 */
export function filterAndSortTabulation<
  T extends { student: { rollNo: number }; tabulation: Tabulation; merit: MeritKey },
>(
  rows: readonly T[],
  options: { sortBy: TabulationSort; hideUnmarked: boolean },
): T[] {
  const filtered = options.hideUnmarked
    ? rows.filter((r) => hasAnySubjectMarked(r.tabulation))
    : [...rows];
  if (options.sortBy === 'merit') {
    filtered.sort((a, b) => compareMerit(a.merit, b.merit));
  } else {
    filtered.sort((a, b) => a.student.rollNo - b.student.rollNo);
  }
  return filtered;
}
