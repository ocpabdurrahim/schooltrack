import { describe, expect, it } from 'vitest';
import {
  BLOCKS_PER_PAGE,
  ROWS_PER_BLOCK,
  TOTAL,
  formColumns,
  formEntered,
  formHeading,
  formRows,
  markFormPages,
} from './markform';
import { parseMarkParts } from './batch';

/** Web only, by the user's choice on 2026-12-01: this is office printing. */

const HISTORY = {
  subjectName: 'HISTORY',
  fullMarks: 100,
  components: [{ name: 'CQ', max: 70 }, { name: 'MCQ', max: 30 }],
};
const ICT = {
  subjectName: 'ICT',
  fullMarks: 50,
  components: [{ name: 'MCQ', max: 25 }, { name: 'PRACTICAL', max: 25 }],
};
const ENGLISH = { subjectName: 'ENGLISH 1ST PAPER', fullMarks: 100 };

const sat = (rollNo: number, cq: number, mcq: number) => ({
  rollNo,
  entered: { parts: { CQ: cq, MCQ: mcq }, total: cq + mcq },
});

describe('the columns the printed form carries', () => {
  it('is one per part, then Total', () => {
    expect(formColumns(HISTORY).map((c) => c.label)).toEqual(['CQ', 'MCQ', 'Total']);
  });

  it('keeps what each column is out of, for the heading', () => {
    expect(formColumns(HISTORY).map((c) => c.max)).toEqual([70, 30, 100]);
  });

  it('shortens PRACTICAL to the heading the pad uses', () => {
    expect(formHeading('PRACTICAL')).toBe('Prac');
    expect(formColumns(ICT).map((c) => c.label)).toEqual(['MCQ', 'Prac', 'Total']);
  });

  it('prints ONLY Total for a paper with no parts, not four empty columns', () => {
    expect(formColumns(ENGLISH).map((c) => c.label)).toEqual(['Total']);
  });
});

describe('a row for every roll, whether or not anyone is on it', () => {
  it('holds the place of a roll with no student, so the rows line up with the pad', () => {
    const rows = formRows([sat(1, 51, 18), sat(4, 40, 15)], HISTORY);
    expect(rows.map((r) => r.roll)).toEqual([1, 2, 3, 4]);
    expect(rows.map((r) => r.vacant)).toEqual([false, true, true, false]);
  });

  it('leaves an unmarked roll blank rather than nought', () => {
    const rows = formRows([{ rollNo: 1 }, sat(2, 20, 10)], HISTORY);
    expect(rows[0].values).toEqual([null, null, null]);
    expect(rows[1].values).toEqual([20, 10, 30]);
  });

  it('keeps a real zero, which is a mark and a failing one', () => {
    const rows = formRows([{ rollNo: 1, entered: { parts: { CQ: 0, MCQ: 11 }, total: 11 } }], HISTORY);
    expect(rows[0].values).toEqual([0, 11, 11]);
  });

  it('shows nothing in the parts of an absent student, and flags the row', () => {
    const rows = formRows([{ rollNo: 1, entered: { total: null, absent: true } }], HISTORY);
    expect(rows[0].absent).toBe(true);
    expect(rows[0].values).toEqual([null, null, null]);
  });

  it('starts at the block the section reaches, not always at roll 1', () => {
    const rows = formRows([sat(40, 30, 10), sat(45, 30, 10)], HISTORY);
    expect(rows[0].roll).toBe(ROWS_PER_BLOCK + 1);     // 34, the block boundary
    expect(rows[rows.length - 1].roll).toBe(45);
  });

  it('has nothing to draw for a section with no students', () => {
    expect(formRows([], HISTORY)).toEqual([]);
    expect(markFormPages([], HISTORY)).toEqual([]);
  });
});

describe('blocks across the page, the way the pad is laid out', () => {
  const many = Array.from({ length: 78 }, (_, i) => sat(i + 1, 40, 15));

  it('cuts the rolls into blocks of thirty-three', () => {
    const [page] = markFormPages(many, HISTORY);
    expect(page.blocks.map((b) => b.length)).toEqual([33, 33, 12]);
    expect(page.blocks[1][0].roll).toBe(34);
    expect(page.blocks[2][0].roll).toBe(67);
  });

  it('fits a section of 78 on ONE sheet, like the paper', () => {
    expect(markFormPages(many, HISTORY)).toHaveLength(1);
  });

  it('drops the third block when the section does not reach it', () => {
    const forty = Array.from({ length: 45 }, (_, i) => sat(i + 1, 40, 15));
    const [page] = markFormPages(forty, HISTORY);
    expect(page.blocks).toHaveLength(2);
  });

  it('starts a second sheet past ninety-nine rather than squeezing', () => {
    const huge = Array.from({ length: 120 }, (_, i) => sat(i + 1, 40, 15));
    const pages = markFormPages(huge, HISTORY);
    expect(pages).toHaveLength(2);
    expect(pages[0].blocks).toHaveLength(BLOCKS_PER_PAGE);
    expect(pages[1].blocks[0][0].roll).toBe(100);
  });
});

describe('what the foot of the sheet reports', () => {
  it('counts entered, absent and still blank', () => {
    expect(formEntered([
      sat(1, 50, 20),
      { rollNo: 2, entered: { total: null, absent: true } },
      { rollNo: 3 },
      { rollNo: 4, entered: { parts: {}, total: null } },
    ])).toEqual({ entered: 1, absent: 1, blank: 2 });
  });
});

describe('THE TRAP: this sheet is for paper, never for upload', () => {
  /**
   * The reader matches columns by name. Three blocks means three Roll columns,
   * and it would take the first and lose rolls 34 upward without a word. This
   * test exists so that nobody "helpfully" wires this format into the uploader
   * without noticing what it costs.
   */
  it('a three-block grid read as a spreadsheet loses every roll past the first block', () => {
    const rows = formRows(Array.from({ length: 66 }, (_, i) => sat(i + 1, 40, 15)), HISTORY);
    const blocks = [rows.slice(0, 33), rows.slice(33, 66)];
    const grid = [
      ['Roll', 'CQ', 'MCQ', 'Total', 'Roll', 'CQ', 'MCQ', 'Total'],
      ...blocks[0].map((r, i) => [
        String(r.roll), String(r.values[0]), String(r.values[1]), String(r.values[2]),
        String(blocks[1][i].roll), String(blocks[1][i].values[0]),
        String(blocks[1][i].values[1]), String(blocks[1][i].values[2]),
      ]),
    ];
    const read = parseMarkParts(grid, ['CQ', 'MCQ']);
    const rollsRead = read.rows
      .map((r) => r.rollNo)
      .filter((n): n is number => n !== null)
      .sort((a, b) => a - b);
    expect(Math.max(...rollsRead)).toBe(33);
    expect(rollsRead).not.toContain(34);
  });
});

describe('the column order is the order the values come back in', () => {
  it('matches values to columns position by position, including TOTAL last', () => {
    const cols = formColumns(ICT);
    expect(cols[cols.length - 1].name).toBe(TOTAL);
    const [row] = formRows(
      [{ rollNo: 1, entered: { parts: { MCQ: 20, PRACTICAL: 22 }, total: 42 } }],
      ICT,
    );
    expect(Object.fromEntries(cols.map((c, i) => [c.label, row.values[i]])))
      .toEqual({ MCQ: 20, Prac: 22, Total: 42 });
  });
});
