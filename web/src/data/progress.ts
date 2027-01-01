/**
 * One student, two exams, side by side.
 *
 * A result sheet answers "how did the class do". A parent at a desk asks
 * something else: is my child doing better than last time? That is two
 * exams' marks on one line per subject, and the difference spelled out, so
 * nobody has to subtract eleven pairs of numbers in their head and nobody
 * has to be trusted to have done it right.
 *
 * WHAT IT WILL NOT DO is compare two things that are not comparable. A
 * subject sat in one exam and not the other has no difference to report, and
 * says so with a dash rather than counting the missing one as nought — the
 * same rule the rest of the app keeps, and the one that matters most here,
 * because "down 70 marks" against a paper the child never sat is the kind of
 * figure that gets a child shouted at.
 *
 * This file has a twin: android/.../data/Progress.kt.
 */

import type { SubjectGrade, SubjectMark, Tabulation } from './grading';
import type { StudentResult } from './exams';
import { compareMerit } from './merit';
import { partLabel } from './cellparts';
import { subjectRank } from './subjectorder';

type Cell = SubjectMark & SubjectGrade;

export type PaperProgress = {
  paperName: string;
  fullMarks: number;
  fullBefore: number | null;
  fullAfter: number | null;
  before: number | null;
  after: number | null;
  partsBefore: PartMarks;
  partsAfter: PartMarks;
  /** True when the paper has sub-parts (e.g. CQ/MCQ) rather than a single WRITTEN mark. */
  hasParts: boolean;
  highestBefore: number | null;
  highestAfter: number | null;
};

/** One subject's line: what it was, what it is, and the move between them. */
export type SubjectProgress = {
  subjectId: string;
  subjectName: string;
  fullMarks: number;
  /**
   * What each exam marked this subject OUT OF, kept apart because they can
   * differ: a half-yearly paper out of 50 and an annual out of 100 is
   * ordinary, and a percentage worked out against the wrong denominator is
   * worse than no percentage at all. Null when that exam did not sit it.
   */
  fullBefore: number | null;
  fullAfter: number | null;
  /** The earlier exam, then the later one. Null: not sat, or not marked. */
  before: number | null;
  after: number | null;
  beforeLetter: string;
  afterLetter: string;
  /** after − before, and null unless BOTH are real figures. */
  change: number | null;
  /**
   * The component marks of each exam, added up per label — MCQ, CQ,
   * PRACTICAL, WRITTEN. Papers merged into one graded unit (Bangla 1st and
   * 2nd) have their like parts SUMMED, so a combined Bangla out of 200 shows
   * one MCQ figure rather than two, which is what a column headed MCQ can
   * honestly hold. A label the subject is not marked in is simply absent.
   */
  partsBefore: PartMarks;
  partsAfter: PartMarks;
  /**
   * Individual paper marks when a multi-paper written unit (e.g. English
   * 1st + 2nd Paper) is merged into one row without separate part columns,
   * so both paper marks can still be shown inside the Total cell.
   */
  papersBefore: (number | null)[];
  papersAfter: (number | null)[];
  /** Section highest mark in each exam for this subject, null if unentered/absent for all. */
  highestBefore: number | null;
  highestAfter: number | null;
  /** Individual papers when two or more papers (e.g. Bangla or English 1st & 2nd) were merged. */
  papers: PaperProgress[];
};

/** Component marks keyed by label, already summed across merged papers. */
export type PartMarks = Record<string, number>;

export type Progress = {
  subjects: SubjectProgress[];
  totalBefore: number | null;
  totalAfter: number | null;
  totalChange: number | null;
  /**
   * What those totals were out of, one per exam. Added up over the SAME
   * subjects the totals are, so a percentage made from them compares like
   * with like.
   */
  fullBefore: number | null;
  fullAfter: number | null;
  /**
   * Which component columns this student's sheet needs, in the order a
   * marksheet prints them. Only the ones they ACTUALLY have marks in: a
   * humanities student gets MCQ and CQ, a science student also Practical,
   * and printing all four always would leave empty columns and push the
   * table past the page for no gain.
   */
  partLabels: string[];
  gpaBefore: number | null;
  gpaAfter: number | null;
  gpaChange: number | null;
  /** Merit position in each exam, where the sheet gave one. */
  positionBefore: number | null;
  positionAfter: number | null;
  /** Positive means they moved UP the list — 12th to 7th is +5, not −5. */
  positionChange: number | null;
  /**
   * What to say in one word, from the GPA: a figure a parent already knows
   * how to read, and the one the school itself is judged on.
   *
   * 'unknown' while either exam is unfinished. Not 'the same' — a result
   * that is not in yet is not a result that stood still.
   */
  verdict: 'better' | 'worse' | 'same' | 'unknown';
};

/** A figure only counts as a figure when it is one. */
const real = (n: number | null | undefined): n is number =>
  n !== null && n !== undefined && Number.isFinite(n);

const diff = (before: number | null, after: number | null) =>
  (real(before) && real(after) ? after - before : null);

/** The subject's total as the sheet prints it; absent is nought, not blank. */
const markOf = (c: Cell | undefined): number | null => {
  if (!c) return null;
  if (c.absent) return 0;
  return real(c.total) ? c.total : null;
};

const letterOf = (c: Cell | undefined): string => {
  if (!c) return '';
  return c.absent ? 'F' : c.letter;
};

/**
 * The order a marksheet prints the parts in. Anything the school invents
 * later still appears — after these, alphabetically — rather than vanishing
 * because this list had not heard of it.
 */
const PART_ORDER = ['MCQ', 'CQ', 'PRACTICAL', 'WRITTEN'];

const partRank = (label: string): number => {
  const i = PART_ORDER.indexOf(label);
  return i === -1 ? PART_ORDER.length : i;
};

/**
 * One exam's component marks for one subject, added up per label.
 *
 * An absent student has no parts to show: the row says so with its grade,
 * and a line of noughts across the components would be a different claim —
 * that they sat it and scored nothing in each.
 */
function partsByLabel(c: Cell | undefined): PartMarks {
  const out: PartMarks = {};
  if (!c || c.absent || !c.components?.length) return out;
  for (const comp of c.components) {
    const v = c.parts?.[comp.name];
    if (v === null || v === undefined || !Number.isFinite(v)) continue;
    const label = partLabel(comp.name, comp.paper).toUpperCase();
    // WRITTEN duplicates the subject Total (e.g. English), so keep it out
    // of the sub-part columns and show combined papers inside Total instead.
    if (label === 'WRITTEN') continue;
    out[label] = (out[label] ?? 0) + v;
  }
  return out;
}

/**
 * Per-paper marks for a multi-paper written subject (e.g. English 1st & 2nd
 * paper) whose sub-parts are all WRITTEN, ordered as the papers appear.
 */
function paperMarks(c: Cell | undefined): (number | null)[] {
  if (!c || c.absent || !c.components?.length) return [];
  if (!c.components.every((comp) => partLabel(comp.name, comp.paper).toUpperCase() === 'WRITTEN')) {
    return [];
  }
  const byPaper = new Map<string, number | null>();
  for (const comp of c.components) {
    const paper = comp.paper?.trim();
    if (!paper) return [];
    const v = c.parts?.[comp.name];
    const has = v !== null && v !== undefined && Number.isFinite(v);
    const prev = byPaper.get(paper);
    if (has) {
      byPaper.set(paper, (prev ?? 0) + v);
    } else if (!byPaper.has(paper)) {
      byPaper.set(paper, null);
    }
  }
  if (byPaper.size < 2) return [];
  const list = [...byPaper.values()];
  return list.some((v) => v !== null) ? list : [];
}

/** "Pract", "Writ" — the headings p43 prints, short enough for a column. */
export function shortPart(label: string): string {
  if (label === 'PRACTICAL') return 'Pract';
  if (label === 'WRITTEN') return 'Writ';
  if (label === 'MCQ' || label === 'CQ') return label;
  return label.charAt(0) + label.slice(1).toLowerCase();
}

/**
 * The two tabulations as one list of subjects.
 *
 * The union of both, in the school's order, because a student may have
 * changed stream between the exams or sat a 4th subject in only one of them.
 * Matched on subjectId: a renamed subject is still the same subject, and two
 * subjects that happen to share a name are not.
 */
type PaperSnap = {
  paperName: string;
  full: number;
  mark: number | null;
  parts: PartMarks;
  hasParts: boolean;
};

function splitPapers(c: Cell | undefined): PaperSnap[] {
  if (!c?.components?.length) return [];
  const groups = new Map<string, typeof c.components>();
  for (const comp of c.components) {
    const paper = comp.paper?.trim();
    if (!paper) return [];
    const list = groups.get(paper);
    if (list) list.push(comp);
    else groups.set(paper, [comp]);
  }
  if (groups.size < 2) return [];
  const out: PaperSnap[] = [];
  for (const [paperName, comps] of groups) {
    let full = 0;
    let sum = 0;
    let allEntered = !c.absent;
    const parts: PartMarks = {};
    let hasParts = false;
    for (const comp of comps) {
      full += comp.max;
      const label = partLabel(comp.name, comp.paper).toUpperCase();
      if (label !== 'WRITTEN') hasParts = true;
      const v = c.parts?.[comp.name];
      const ok = !c.absent && v !== null && v !== undefined && Number.isFinite(v);
      if (ok) {
        sum += v;
        if (label !== 'WRITTEN') parts[label] = (parts[label] ?? 0) + v;
      } else {
        allEntered = false;
      }
    }
    out.push({
      paperName,
      full,
      mark: allEntered ? sum : null,
      parts,
      hasParts,
    });
  }
  return out;
}

function buildPapers(
  subjectId: string,
  a: Cell | undefined,
  b: Cell | undefined,
  highestPapersBefore?: Record<string, number>,
  highestPapersAfter?: Record<string, number>,
): PaperProgress[] {
  const wasList = splitPapers(a);
  const nowList = splitPapers(b);
  const wasMap = new Map(wasList.map((p) => [p.paperName, p]));
  const nowMap = new Map(nowList.map((p) => [p.paperName, p]));
  const names: string[] = [];
  for (const p of [...wasList, ...nowList]) {
    if (!names.includes(p.paperName)) names.push(p.paperName);
  }
  if (names.length < 2) return [];
  return names.map((paperName) => {
    const pa = wasMap.get(paperName);
    const pb = nowMap.get(paperName);
    const key = `${subjectId}|${paperName}`;
    return {
      paperName,
      fullMarks: pb?.full ?? pa?.full ?? 0,
      fullBefore: pa ? pa.full : null,
      fullAfter: pb ? pb.full : null,
      before: pa?.mark ?? null,
      after: pb?.mark ?? null,
      partsBefore: pa?.parts ?? {},
      partsAfter: pb?.parts ?? {},
      hasParts: Boolean(pb?.hasParts || pa?.hasParts),
      highestBefore: pa ? (highestPapersBefore?.[key] ?? null) : null,
      highestAfter: pb ? (highestPapersAfter?.[key] ?? null) : null,
    };
  });
}

export function progressFor(
  before: Tabulation | null,
  after: Tabulation | null,
  options: {
    before?: number | null;
    after?: number | null;
    highestBefore?: Record<string, number>;
    highestAfter?: Record<string, number>;
    highestPapersBefore?: Record<string, number>;
    highestPapersAfter?: Record<string, number>;
  } = {},
): Progress {
  const was = new Map((before?.subjects ?? []).map((c) => [c.subjectId, c as Cell]));
  const now = new Map((after?.subjects ?? []).map((c) => [c.subjectId, c as Cell]));

  const ids: string[] = [];
  for (const id of [...was.keys(), ...now.keys()]) if (!ids.includes(id)) ids.push(id);

  const subjects = ids
    .map((id) => {
      const a = was.get(id);
      const b = now.get(id);
      const any = (b ?? a) as Cell;
      const beforeMark = markOf(a);
      const afterMark = markOf(b);
      return {
        subjectId: id,
        subjectName: any.subjectName,
        fullMarks: any.fullMarks,
        fullBefore: a ? a.fullMarks : null,
        fullAfter: b ? b.fullMarks : null,
        before: beforeMark,
        after: afterMark,
        beforeLetter: letterOf(a),
        afterLetter: letterOf(b),
        change: diff(beforeMark, afterMark),
        partsBefore: partsByLabel(a),
        partsAfter: partsByLabel(b),
        papersBefore: paperMarks(a),
        papersAfter: paperMarks(b),
        highestBefore: a ? (options.highestBefore?.[id] ?? null) : null,
        highestAfter: b ? (options.highestAfter?.[id] ?? null) : null,
        papers: buildPapers(
          id,
          a,
          b,
          options.highestPapersBefore,
          options.highestPapersAfter,
        ),
      };
    })
    .sort((x, y) => subjectRank(x) - subjectRank(y) || x.subjectName.localeCompare(y.subjectName));

  // The totals are added up from the subjects BOTH exams have, so the two
  // figures are of the same thing. A subject in only one of them would make
  // one total bigger for a reason that has nothing to do with the child.
  let totalBefore: number | null = null;
  let totalAfter: number | null = null;
  let fullBefore: number | null = null;
  let fullAfter: number | null = null;
  for (const s of subjects) {
    if (!real(s.before) || !real(s.after)) continue;
    totalBefore = (totalBefore ?? 0) + s.before;
    totalAfter = (totalAfter ?? 0) + s.after;
    fullBefore = (fullBefore ?? 0) + (s.fullBefore ?? 0);
    fullAfter = (fullAfter ?? 0) + (s.fullAfter ?? 0);
  }

  const seen = new Set<string>();
  for (const sp of subjects) {
    for (const k of Object.keys(sp.partsBefore)) seen.add(k);
    for (const k of Object.keys(sp.partsAfter)) seen.add(k);
  }
  const partLabels = [...seen].sort(
    (x, y) => partRank(x) - partRank(y) || x.localeCompare(y),
  );

  const gpaBefore = before && !before.incomplete ? before.gpa : null;
  const gpaAfter = after && !after.incomplete ? after.gpa : null;
  const gpaChange = diff(gpaBefore, gpaAfter);

  const positionBefore = real(options.before) ? options.before : null;
  const positionAfter = real(options.after) ? options.after : null;

  return {
    subjects,
    totalBefore,
    totalAfter,
    totalChange: diff(totalBefore, totalAfter),
    fullBefore,
    fullAfter,
    partLabels,
    gpaBefore,
    gpaAfter,
    gpaChange,
    positionBefore,
    positionAfter,
    // Up the list is a SMALLER number, so the sign is turned over: a parent
    // reading "+5" should not have to be told it means fifth better.
    positionChange: real(positionBefore) && real(positionAfter)
      ? positionBefore - positionAfter
      : null,
    verdict: gpaChange === null ? 'unknown'
      : gpaChange > 0 ? 'better'
        : gpaChange < 0 ? 'worse' : 'same',
  };
}

/** "+0.33", "−12", "0" — the sign always shown, because that is the point. */
export function signed(n: number | null, places = 0): string {
  if (!real(n)) return '—';
  const fixed = Math.abs(n).toFixed(places);
  if (Number(fixed) === 0) return places ? `0.${'0'.repeat(places)}` : '0';
  return `${n > 0 ? '+' : '−'}${fixed}`;
}

/**
 * How much of the combined figure each exam carries.
 *
 * Shares, not necessarily percentages: {before: 30, after: 70} and
 * {before: 3, after: 7} mean the same thing, because they are divided by
 * their own sum before use. A school that counts the half-yearly for 30 and
 * the annual for 70 writes it the way it says it out loud.
 */
export type Weights = { before: number; after: number };

/** Both exams counting the same — the obvious starting point. */
export const EVEN: Weights = { before: 50, after: 50 };

/**
 * The two shares as fractions of one, or null when there is nothing to
 * divide by. Negatives are floored at nought rather than allowed to pull a
 * percentage below zero or above a hundred.
 */
function share(w: Weights): { b: number; a: number } | null {
  const b = Math.max(0, real(w.before) ? w.before : 0);
  const a = Math.max(0, real(w.after) ? w.after : 0);
  const sum = b + a;
  return sum > 0 ? { b: b / sum, a: a / sum } : null;
}

/** Marks as a percentage of what they were out of. */
export function percentOf(mark: number | null, full: number | null): number | null {
  if (!real(mark) || !real(full) || full <= 0) return null;
  return (mark / full) * 100;
}

/**
 * One subject's mark across both exams, weighted.
 *
 * Each exam is turned into a percentage FIRST and the two percentages are
 * then weighed, rather than adding the raw marks: that is the only way the
 * split means what it says when the papers are out of different totals. A
 * 30/70 split on a 50-mark paper and a 100-mark one is still 30/70 here,
 * where adding the marks would quietly make it 18/82.
 *
 * Null unless BOTH exams marked it — the rule the whole file keeps. A
 * percentage that silently counts an unsat paper as nought is the figure
 * that gets a child shouted at.
 */
export function subjectPercent(s: SubjectProgress, w: Weights): number | null {
  const sh = share(w);
  if (!sh) return null;
  const b = percentOf(s.before, s.fullBefore);
  const a = percentOf(s.after, s.fullAfter);
  if (b === null || a === null) return null;
  return b * sh.b + a * sh.a;
}

/**
 * The whole report's combined percentage.
 *
 * Worked from the TOTALS, not by averaging the subject percentages, so a
 * subject out of 50 does not weigh as heavily as one out of 100. Same
 * subjects, same rule, same answer a teacher would get on paper.
 */
export function overallPercent(p: Progress, w: Weights): number | null {
  const sh = share(w);
  if (!sh) return null;
  const b = percentOf(p.totalBefore, p.fullBefore);
  const a = percentOf(p.totalAfter, p.fullAfter);
  if (b === null || a === null) return null;
  return b * sh.b + a * sh.a;
}

/** "73.25%", or a dash when there is no honest figure to print. */
export function pctText(n: number | null, places = 2): string {
  return real(n) ? `${n.toFixed(places)}%` : '—';
}

/**
 * One exam's own bottom line, for the summary table under the subjects.
 *
 * Every figure comes straight from that exam's result, never recomputed
 * here, so the progress report can never contradict the result sheet the
 * same exam already printed. That is p43's rule and it is worth keeping.
 */
export type ExamSummary = {
  total: number | null;
  gpa: number | null;
  letter: string;
  position: number | null;
  /** 'Passed' | 'Failed' | '—' while the marks are not all in. */
  result: string;
};

export function examSummary(
  t: Tabulation | null,
  total: number | null,
  position: number | null,
): ExamSummary {
  if (!t) return { total: null, gpa: null, letter: '—', position: null, result: '—' };
  return {
    total: real(total) ? total : null,
    gpa: t.incomplete ? null : t.gpa,
    letter: t.incomplete ? '—' : t.letter,
    position,
    // An unfinished exam has not been passed OR failed yet, and saying
    // either would be a claim about a mark nobody has entered.
    result: t.incomplete ? '—' : t.failed.length ? 'Failed' : 'Passed',
  };
}

export type ProgressFilter = {
  hideBeforeAbsent?: boolean;
  hideBeforeUnentered?: boolean;
  hideAfterAbsent?: boolean;
  hideAfterUnentered?: boolean;
  hideAbsent?: boolean;
  hideUnentered?: boolean;
};

export type ProgressSort = 'roll' | 'merit-after' | 'merit-before' | 'merit-combined';

/** True if any subject in this exam was marked absent. */
export function hasAbsentSubject(t: Tabulation | null | undefined): boolean {
  return Boolean(t && t.subjects.some((s) => s.absent));
}

/**
 * True when compulsory marks are not all entered yet (or nothing was entered
 * at all for this exam).
 */
export function hasUnenteredMarks(t: Tabulation | null | undefined): boolean {
  if (!t) return true;
  if (t.incomplete) return true;
  return t.subjects.every((s) => s.total === null && !s.absent);
}

/** Whether a student row passes the Progress Report visibility filters. */
export function matchesProgressFilter(
  was: Tabulation | null,
  now: Tabulation | null,
  filter: ProgressFilter,
): boolean {
  const beforeAbsent = filter.hideBeforeAbsent || filter.hideAbsent;
  const afterAbsent = filter.hideAfterAbsent || filter.hideAbsent;
  const beforeUnentered = filter.hideBeforeUnentered || filter.hideUnentered;
  const afterUnentered = filter.hideAfterUnentered || filter.hideUnentered;
  if (beforeAbsent && hasAbsentSubject(was)) return false;
  if (afterAbsent && hasAbsentSubject(now)) return false;
  if (beforeUnentered && hasUnenteredMarks(was)) return false;
  if (afterUnentered && hasUnenteredMarks(now)) return false;
  return true;
}

/** Filters later-exam student results against both exams' tabulations. */
export function filterProgressResults(
  after: readonly StudentResult[],
  before: readonly StudentResult[],
  filter: ProgressFilter,
): StudentResult[] {
  if (
    !filter.hideAbsent &&
    !filter.hideUnentered &&
    !filter.hideBeforeAbsent &&
    !filter.hideBeforeUnentered &&
    !filter.hideAfterAbsent &&
    !filter.hideAfterUnentered
  ) {
    return [...after];
  }
  const byId = new Map(before.map((b) => [b.student.studentId, b]));
  return after.filter((r) =>
    matchesProgressFilter(byId.get(r.student.studentId)?.tabulation ?? null, r.tabulation, filter),
  );
}

/** Highest mark scored in the section for each subjectId, skipping absent/blank rows. */
export function highestBySubject(results: readonly StudentResult[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of results) {
    for (const s of r.tabulation.subjects) {
      if (s.absent || !real(s.total)) continue;
      const cur = out[s.subjectId];
      if (cur === undefined || s.total > cur) out[s.subjectId] = s.total;
    }
  }
  return out;
}

/**
 * Highest mark scored in each individual paper of a multi-paper subject,
 * keyed by `${subjectId}|${paperName}`.
 */
export function highestByPaper(results: readonly StudentResult[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of results) {
    for (const s of r.tabulation.subjects) {
      for (const p of splitPapers(s)) {
        if (!real(p.mark)) continue;
        const key = `${s.subjectId}|${p.paperName}`;
        const cur = out[key];
        if (cur === undefined || p.mark > cur) out[key] = p.mark;
      }
    }
  }
  return out;
}

export type CombinedRanking = {
  studentId: string;
  beforePercent: number;
  afterPercent: number;
  combinedPercent: number;
  beforeMarks: number;
  afterMarks: number;
  combinedMarks: number;
  failedAfter: number;
  position: number;
  satBefore: boolean;
  satAfter: boolean;
};

function examTotalsForRanking(t: Tabulation | null | undefined): {
  obtained: number;
  full: number;
  pct: number;
  sat: boolean;
} {
  if (!t || !t.subjects.length) {
    return { obtained: 0, full: 0, pct: 0, sat: false };
  }
  let obtained = 0;
  let full = 0;
  let sat = false;
  for (const s of t.subjects) {
    const hasMark = !s.absent && real(s.total);
    if (hasMark || s.absent) sat = true;
    if (!s.isOptional) {
      full += s.fullMarks;
      if (hasMark) obtained += s.total as number;
    } else if (hasMark || s.absent) {
      full += s.fullMarks;
      if (hasMark) obtained += s.total as number;
    }
  }
  const pct = sat && full > 0 ? (obtained / full) * 100 : 0;
  return { obtained: sat ? obtained : 0, full, pct, sat };
}

/**
 * Ranks a section across two weighted exams (e.g. 30% Half Yearly + 70% Annual).
 *
 * Unlike `overallPercent`, missing the earlier or later exam does not skip the
 * student — unentered or unsat exam marks count as 0% for that exam's share,
 * so a student who skipped Half Yearly cannot outrank someone whose combined
 * two-exam score is higher. Passing the later exam (fewer fails) takes
 * priority, then higher combined percentage, higher weighted marks, later
 * exam merit tie-breakers, and finally roll number.
 */
export function combinedRankings(
  after: readonly StudentResult[],
  before: readonly StudentResult[],
  weights: Weights,
): Map<string, CombinedRanking> {
  const sh = share(weights) ?? { b: 0, a: 1 };
  const beforeById = new Map(before.map((b) => [b.student.studentId, b]));

  type Entry = CombinedRanking & { row: StudentResult };
  const entries: Entry[] = after.map((row) => {
    const was = beforeById.get(row.student.studentId);
    const bStats = examTotalsForRanking(was?.tabulation);
    const aStats = examTotalsForRanking(row.tabulation);
    const combinedPercent = bStats.pct * sh.b + aStats.pct * sh.a;
    const combinedMarks = bStats.obtained * sh.b + aStats.obtained * sh.a;
    return {
      studentId: row.student.studentId,
      beforePercent: bStats.pct,
      afterPercent: aStats.pct,
      combinedPercent,
      beforeMarks: bStats.obtained,
      afterMarks: aStats.obtained,
      combinedMarks,
      failedAfter: row.merit.failed,
      position: 0,
      satBefore: bStats.sat,
      satAfter: aStats.sat,
      row,
    };
  });

  entries.sort((x, y) => {
    if (x.failedAfter !== y.failedAfter) return x.failedAfter - y.failedAfter;
    const xPct = Math.round(x.combinedPercent * 1e6);
    const yPct = Math.round(y.combinedPercent * 1e6);
    if (xPct !== yPct) return yPct - xPct;
    const xMarks = Math.round(x.combinedMarks * 1e6);
    const yMarks = Math.round(y.combinedMarks * 1e6);
    if (xMarks !== yMarks) return yMarks - xMarks;
    return compareMerit(x.row.merit, y.row.merit);
  });

  const out = new Map<string, CombinedRanking>();
  entries.forEach((e, idx) => {
    const { row: _drop, ...ranking } = e;
    out.set(e.studentId, { ...ranking, position: idx + 1 });
  });
  return out;
}

/** Orders progress results by roll number or by either exam's (or combined) merit list. */
export function sortProgressResults(
  after: readonly StudentResult[],
  before: readonly StudentResult[],
  sortBy: ProgressSort,
  weights?: Weights | null,
): StudentResult[] {
  if (sortBy === 'roll') {
    return [...after].sort((a, b) => a.student.rollNo - b.student.rollNo);
  }
  if (sortBy === 'merit-combined' && weights) {
    const ranks = combinedRankings(after, before, weights);
    return [...after].sort(
      (a, b) => (ranks.get(a.student.studentId)?.position ?? 999999)
        - (ranks.get(b.student.studentId)?.position ?? 999999),
    );
  }
  if (sortBy === 'merit-after') {
    return [...after].sort((a, b) => compareMerit(a.merit, b.merit));
  }
  const byId = new Map(before.map((b) => [b.student.studentId, b]));
  return [...after].sort((a, b) => {
    const wa = byId.get(a.student.studentId);
    const wb = byId.get(b.student.studentId);
    if (wa && wb) return compareMerit(wa.merit, wb.merit);
    if (wa) return -1;
    if (wb) return 1;
    return a.student.rollNo - b.student.rollNo;
  });
}
