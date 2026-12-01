import type { TemplateStudent, TemplateSubject } from './marktemplate';

/**
 * The school's own paper mark form, filled in from what has been entered.
 *
 * The office writes marks on a pre-printed sheet: three blocks of thirty-three
 * rolls side by side, each block Roll | CQ | MCQ | Prac | Total, under a head
 * naming the exam, the year, the class and the subject. This builds that same
 * sheet from the database so a filled copy can be printed and filed beside the
 * handwritten one, or checked against it.
 *
 * THIS IS A PRINTING FORMAT, NOT AN UPLOAD FORMAT, and the two must not be
 * confused. Mark entry reads a spreadsheet by COLUMN NAME; a sheet with three
 * Roll columns would match the first and quietly ignore rolls 34 upward, which
 * is two thirds of a section silently lost. Correcting a mark stays the job of
 * the one-row-per-student sheet in marktemplate.ts, which reads back through
 * the parser that wrote it. Nothing here is ever parsed.
 *
 * THE COLUMNS ARE THE SUBJECT'S OWN PARTS, not the four the paper carries. The
 * printed pad is generic, so a History sheet has a Practical column that is
 * blank on every one of ninety-nine rows. A sheet generated for History prints
 * CQ, MCQ and Total, because a column that can never be filled is not a column
 * the reader has to check.
 *
 * THE GRID RUNS BY ROLL, NOT BY STUDENT. A roll with nobody on it prints as an
 * empty row rather than being closed up, so roll 47 sits where roll 47 sits on
 * the paper and the two can be read side by side without counting.
 */

/** Rolls down one block — what the printed pad uses. */
export const ROWS_PER_BLOCK = 33;

/** Blocks across one sheet of paper. */
export const BLOCKS_PER_PAGE = 3;

export type FormColumn = {
  /** The component name, or TOTAL for the last column. */
  name: string;
  /** "CQ", "MCQ", "Prac", "Total" — the heading as it prints. */
  label: string;
  /** What the column is out of, when that is known. */
  max: number | null;
};

/** The one column name that is not a component. */
export const TOTAL = '__total__';

export type FormRow = {
  roll: number;
  /** One per column of `formColumns`, in the same order. Null prints blank. */
  values: (number | null)[];
  /** Sat and missed: the total cell says so instead of standing empty. */
  absent: boolean;
  /**
   * Nobody ON THIS PAPER carries this roll, which is two different things: the
   * roll is unused in the class, or whoever holds it sits a different paper.
   * The caller decides which students reach here, so both arrive as one flag —
   * and the legend on the sheet has to say both, or a reader of the first kind
   * goes looking for a student who was never there.
   */
  vacant: boolean;
};

export type FormPage = {
  /** Up to BLOCKS_PER_PAGE columns of rows, left to right. */
  blocks: FormRow[][];
};

/** "Prac" rather than "PRACTICAL": the paper's own heading, and it has to fit. */
export function formHeading(name: string): string {
  const n = name.trim().toUpperCase();
  if (n === 'PRACTICAL') return 'Prac';
  if (n === 'WRITTEN') return 'Written';
  return name.trim().toUpperCase();
}

/**
 * The columns this subject's form carries: its parts, then the total.
 *
 * A paper marked out of one number has no parts to show, so it prints a single
 * Total column — the same thing the teacher wrote in the Total box.
 */
export function formColumns(subject: TemplateSubject): FormColumn[] {
  const comps = subject.components ?? [];
  const parts = comps.map((c) => ({
    name: c.name,
    label: formHeading(c.name),
    max: typeof c.max === 'number' ? c.max : null,
  }));
  const full = typeof subject.fullMarks === 'number' ? subject.fullMarks : null;
  return [...parts, { name: TOTAL, label: 'Total', max: full }];
}

/** A number we can print, or null. Zero is a mark and survives this. */
function numberOr(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/**
 * One row per roll, from the lowest block the section reaches to its highest
 * roll.
 *
 * Aligned to block boundaries so a section whose rolls start at 34 begins its
 * form at 34 and not at 1 — the rows still line up with a pad, without a first
 * block that is empty from top to bottom.
 */
export function formRows(
  students: TemplateStudent[],
  subject: TemplateSubject,
): FormRow[] {
  const cols = formColumns(subject);
  const rolls = students
    .map((s) => Number(s.rollNo))
    .filter((n) => Number.isFinite(n) && n > 0);
  if (!rolls.length) return [];

  const highest = Math.max(...rolls);
  const lowest = Math.min(...rolls);
  const first = Math.floor((lowest - 1) / ROWS_PER_BLOCK) * ROWS_PER_BLOCK + 1;

  const byRoll = new Map<number, TemplateStudent>();
  for (const s of students) byRoll.set(Number(s.rollNo), s);

  const rows: FormRow[] = [];
  for (let roll = first; roll <= highest; roll++) {
    const who = byRoll.get(roll);
    const got = who?.entered;
    const absent = Boolean(got?.absent);
    rows.push({
      roll,
      vacant: !who,
      absent,
      values: cols.map((c) => {
        if (!got || absent) return null;
        return c.name === TOTAL ? numberOr(got.total) : numberOr(got.parts?.[c.name]);
      }),
    });
  }
  return rows;
}

/**
 * Those rows cut into blocks, and the blocks laid out across pages.
 *
 * THE LAST BLOCK STOPS AT THE LAST ROLL and is shorter than the others. The
 * printed pad runs to 99 whatever the section holds, but a pad is printed
 * before anyone knows who is in the class and this is printed afterwards:
 * padding a section of 49 out to 66 would add seventeen rows that exist only
 * to be empty, and an empty row on a filled form reads as a mark nobody has
 * entered yet.
 */
export function markFormPages(
  students: TemplateStudent[],
  subject: TemplateSubject,
  rowsPerBlock = ROWS_PER_BLOCK,
  blocksPerPage = BLOCKS_PER_PAGE,
): FormPage[] {
  const rows = formRows(students, subject);
  if (!rows.length) return [];

  const blocks: FormRow[][] = [];
  for (let i = 0; i < rows.length; i += rowsPerBlock) {
    blocks.push(rows.slice(i, i + rowsPerBlock));
  }

  const pages: FormPage[] = [];
  for (let i = 0; i < blocks.length; i += blocksPerPage) {
    pages.push({ blocks: blocks.slice(i, i + blocksPerPage) });
  }
  return pages;
}

/** How many of a section's rolls carry a mark — what the sheet's foot reports. */
export function formEntered(
  students: TemplateStudent[],
): { entered: number; absent: number; blank: number } {
  let entered = 0;
  let absent = 0;
  let blank = 0;
  for (const s of students) {
    if (s.entered?.absent) absent++;
    else if (numberOr(s.entered?.total) !== null) entered++;
    else blank++;
  }
  return { entered, absent, blank };
}
