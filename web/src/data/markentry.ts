/**
 * What a teacher types, turned into the numbers that get stored.
 *
 * This file has a twin: android/.../data/MarkEntryData.kt. Both mark entry
 * screens on both apps go through it, so a mark typed on a phone and the same
 * mark typed in a browser are stored identically — including the total, which
 * is never typed and never trusted from the caller.
 */

import {
  type ResultRow, type Sitter, type Subject, sitsSubject, subjectMarkFor,
} from './exams';
import { type Parts, type SubjectMark, subjectTotal } from './grading';

/** One student's boxes for one subject, exactly as they are on screen. */
export type Typed = {
  marks: string;                      // the single box, when the paper is one mark
  parts: Record<string, string>;      // a box per component, when it is marked in parts
  absent: boolean;
};

export const blankTyped = (): Typed => ({ marks: '', parts: {}, absent: false });

/**
 * A typed box as a number, or null for "not entered".
 *
 * Blank is null rather than 0 — the whole grading engine rests on that
 * difference — and so is anything that is not a number, because a box holding
 * "ab" must not quietly become a mark.
 */
export function numOrNull(raw: string): number | null {
  const v = raw.trim();
  if (v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * The parts and the subject total behind one student's boxes.
 *
 * The total comes from subjectTotal(), the same function the marksheet and the
 * report card use, so the number written to the database can never disagree
 * with the grade printed from it. A paper marked as one mark has no parts at
 * all — null, not an empty map, so nothing is stored that says nothing.
 */
export function partsAndTotal(
  subject: Pick<Subject, 'subjectId' | 'subjectName' | 'fullMarks' | 'components'>,
  typed: Typed,
): { parts: Parts | null; marks: number | null } {
  if (!subject.components?.length) return { parts: null, marks: numOrNull(typed.marks) };

  const parts: Parts = {};
  for (const c of subject.components) parts[c.name] = numOrNull(typed.parts[c.name] ?? '');

  return {
    parts,
    marks: subjectTotal({
      subjectId: subject.subjectId,
      subjectName: subject.subjectName,
      fullMarks: subject.fullMarks,
      marks: null,
      components: subject.components,
      parts,
    }),
  };
}

/** Parts as they come back from the database, as text for the boxes. */
export function typedFrom(
  marks: number | null | undefined,
  parts: Parts | null | undefined,
  absent: boolean,
): Typed {
  return {
    marks: marks === null || marks === undefined ? '' : String(marks),
    parts: Object.fromEntries(
      Object.entries(parts ?? {}).map(([k, v]) => [k, v === null || v === undefined ? '' : String(v)]),
    ),
    absent,
  };
}

/** A part typed above its own maximum — the one mistake worth refusing to save. */
export function overMax(
  subject: Pick<Subject, 'fullMarks' | 'components'>,
  typed: Typed,
): boolean {
  if (subject.components?.length) {
    return subject.components.some((c) => (numOrNull(typed.parts[c.name] ?? '') ?? 0) > c.max);
  }
  return (numOrNull(typed.marks) ?? 0) > subject.fullMarks;
}

// ---------------------------------------------------------------------------
// every subject at once
//
// The mark entry page already holds every subject's marks for the class on
// screen -- it fetched them for the spreadsheets -- so the question "how is
// each subject going?" costs nothing more to answer. What it does need is
// care about WHO sits each paper: a class of forty has forty sitting Bangla
// and six sitting Hindu Religion, and counting both out of forty would say
// thirty-four Hindu Religion papers are missing for ever.

/** One subject's roster, ready to be counted or graded. */
export type Paper = {
  subject: Subject;
  marks: SubjectMark[];
};

/**
 * Build every subject's roster for one class, from what has been saved.
 *
 * A student who sits the paper but has no saved row gets a blank mark rather
 * than being left out -- that is what makes "still to mark" countable. A
 * student who does NOT sit the paper is absent from its roster entirely, and
 * so is never counted as missing.
 */
export function papersFor(
  subjects: Subject[],
  students: (Sitter & { studentId: string })[],
  saved: ResultRow[],
): Paper[] {
  // One pass over the saved rows rather than a scan per student per subject:
  // a class of 50 with 20 subjects is 1,000 lookups, on every keystroke.
  const bySubject = new Map<string, Map<string, ResultRow>>();
  for (const r of saved) {
    let forOne = bySubject.get(r.subjectId);
    if (!forOne) { forOne = new Map(); bySubject.set(r.subjectId, forOne); }
    forOne.set(r.studentId, r);
  }

  return subjects.map((subject) => {
    const rows = bySubject.get(subject.subjectId);
    const marks = students
      .filter((s) => sitsSubject(subject, s))
      // subjectMarkFor, not a second copy of it: the components, the combine
      // group and the full marks reach this table exactly as they reach the
      // marksheet and the report card. Pass subjects already scoped to the
      // class (subjectsForClass) so the junior classes' own full marks and
      // part minimums are the ones counted.
      .map((s) => subjectMarkFor(subject, rows?.get(s.studentId)));
    return { subject, marks };
  });
}
