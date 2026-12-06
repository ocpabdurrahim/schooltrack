/**
 * Pay scales, pay grades and the annual increment ladder.
 *
 * A teacher on the government scale is not paid a number somebody typed. They
 * are paid a POSITION ON A LADDER: a grade gives a scale, the scale gives a
 * starting basic and a ceiling, and each year of service moves them one rung
 * up. "16,000 scale, 9 increments" is the whole description of a salary, and
 * the basic -- 24,870 -- follows from it.
 *
 * THE RUNG IS 5% OF THE CURRENT BASIC, ROUNDED UP TO THE NEXT MULTIPLE OF TEN.
 *
 * That rule is not a guess. It is the one rule that reproduces this school's
 * own payroll: a teacher recorded as 16,000 scale with 9 increments has a
 * basic of 24,870, and this rule gives exactly 24,870 at the ninth rung.
 * Rounding to the NEAREST ten gives 24,820 and rounding DOWN gives 24,800 --
 * both wrong. The same ladder also lands exactly on 38,640 at the eighteenth
 * rung, which is the published ceiling of that scale. Two independent figures,
 * both hit on the nose, which is about as sure as arithmetic about other
 * people's wages gets.
 *
 * WHY THERE IS NO TABLE OF GRADES HERE. It would have been convenient to hold
 * all twenty grades and their scales, so that choosing a grade filled in the
 * figures. It is deliberately absent. The 2015 scale those figures come from
 * is being replaced -- the ninth national pay scale is phasing in from July
 * 2026 -- so a table baked in here would quietly be wrong about this school's
 * own staff within the year, and wrong in the worst possible place: a field
 * that looks authoritative because the app filled it in. The GRADE is recorded
 * as the number people say ("Grade 10") and the SCALE is recorded as the
 * figures the office has in front of them. The ladder below needs neither
 * table nor pay commission: give it a starting basic and it climbs.
 *
 * All arithmetic here is integer arithmetic. 5% of a salary is a fifth of a
 * twentieth, and `basic * 0.05` in floating point is the kind of thing that
 * pays somebody ten taka less than the person at the next desk.
 *
 * Pure, so the web and the phone can be read side by side and seen to agree.
 * The Kotlin twin is android/.../data/StaffScale.kt and the SAME cases are
 * tested on both.
 */

/** A scale: where it starts and where it stops. */
export type Scale = { start: number; ceiling: number };

/** The lowest and highest grade on the national scale. */
export const GRADE_MIN = 1;
export const GRADE_MAX = 20;

const int = (v: unknown): number => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? n : 0;
};

/**
 * The basic one annual increment above this one.
 *
 * Integer throughout: 21 * basic / 200 is the basic plus five per cent in
 * tens, and `+ 199` before the division is how you round a whole number up
 * without ever touching a fraction.
 */
export function nextRung(basic: number): number {
  const b = int(basic);
  if (b <= 0) return 0;
  return Math.floor((21 * b + 199) / 200) * 10;
}

/**
 * The basic after this many years of increments.
 *
 * The ceiling is a stop, not a suggestion: at the top of a grade the
 * increments cease, and somebody left on the same rung for years is a fact
 * about the pay scale rather than an error to be corrected here.
 */
export function basicAfter(start: number, increments: number, ceiling = 0): number {
  let basic = int(start);
  const top = int(ceiling);
  const steps = int(increments);
  if (basic <= 0 || steps <= 0) return Math.max(0, basic);

  for (let i = 0; i < steps; i += 1) {
    if (top > 0 && basic >= top) return top;
    const next = nextRung(basic);
    if (next <= basic) break;            // cannot happen, but never loop for ever
    basic = top > 0 ? Math.min(next, top) : next;
  }
  return basic;
}

/** Every rung from the start of a scale to its ceiling, the start included. */
export function ladder(start: number, ceiling: number): number[] {
  let basic = int(start);
  const top = int(ceiling);
  if (basic <= 0) return [];
  if (top <= basic) return [basic];

  const rungs = [basic];
  // A scale has twenty-odd rungs; the bound is only here so that a ceiling
  // typed with an extra zero cannot spin.
  while (basic < top && rungs.length < 100) {
    const next = nextRung(basic);
    if (next <= basic) break;
    basic = Math.min(next, top);
    rungs.push(basic);
  }
  return rungs;
}

/**
 * How many increments separate a starting basic from a current one.
 *
 * This is the question the office actually asks, because the sheet in front of
 * them has the current basic on it and the increment count is what nobody
 * wrote down. Returns null when the figure is not on the ladder at all -- and
 * that null is worth something: it means the two numbers disagree, which is
 * exactly how a typo in a salary gets noticed.
 */
export function incrementsTo(start: number, basic: number, ceiling = 0): number | null {
  const from = int(start);
  const target = int(basic);
  if (from <= 0 || target <= 0) return null;
  if (target === from) return 0;
  if (target < from) return null;

  let here = from;
  for (let n = 1; n <= 100; n += 1) {
    const next = nextRung(here);
    if (next <= here) return null;
    here = ceiling > 0 ? Math.min(next, int(ceiling)) : next;
    if (here === target) return n;
    if (here > target) return null;
    if (ceiling > 0 && here >= int(ceiling)) return null;
  }
  return null;
}

/**
 * A scale as somebody wrote it down.
 *
 * "16000-38640", "16,000 - 38,640", "16000 – 38640" (an en dash, which is what
 * a word processor turns a hyphen into) and a bare "16000" all parse. A bare
 * figure is a start with no ceiling, which is honest: plenty of records have
 * only the starting figure.
 */
export function parseScale(text: string): Scale | null {
  const cleaned = String(text ?? '').replace(/[,\s৳]/g, '');
  if (!cleaned) return null;

  const parts = cleaned.split(/[-–—to/]+/i).filter((p) => p !== '');
  if (parts.length === 0) return null;

  const start = int(parts[0]);
  if (!(start > 0)) return null;
  if (parts.length === 1) return { start, ceiling: 0 };

  const ceiling = int(parts[1]);
  if (!(ceiling > 0)) return { start, ceiling: 0 };
  if (ceiling < start) return null;       // "38640-16000" is a mistake, not a scale
  return { start, ceiling };
}

/**
 * A scale in the one form it is stored in.
 *
 * "16,000 - 38,640" with an en dash and "16000-38640" are the same scale, and
 * a record that keeps whichever was typed makes "everybody on the 16,000
 * scale" a question no comparison can answer -- which matters, because staff
 * on one scale share a salary structure. Stored as the digits and a hyphen.
 *
 * Text that is not a scale at all is kept EXACTLY as typed. If somebody has
 * written a note in the box, a save must not eat it; the form says the scale
 * could not be read, and the words stay there to be corrected.
 */
export function canonicalScale(text: string | undefined): string {
  const parsed = parseScale(String(text ?? ''));
  if (!parsed) return String(text ?? '').trim();
  return parsed.ceiling > parsed.start
    ? `${parsed.start}-${parsed.ceiling}`
    : String(parsed.start);
}

/** Thousands separated, the way a salary is read aloud. */
export function taka(n: number): string {
  return int(n).toLocaleString('en-US');
}

/** A scale back into words: "16,000 - 38,640", or just "16,000". */
export function formatScale(s: Scale | null): string {
  if (!s || !(s.start > 0)) return '';
  return s.ceiling > s.start ? `${taka(s.start)} - ${taka(s.ceiling)}` : taka(s.start);
}

/**
 * An index number, tidied.
 *
 * The MPO index is quoted with a letter in front of it ("N9000001") and gets
 * typed with stray spaces and in lower case. Folded to upper case with the
 * spaces taken out, so the same index typed twice is the same string twice --
 * which is what makes it usable for spotting a duplicate.
 */
export function cleanIndexNo(text: string): string {
  return String(text ?? '').replace(/\s+/g, '').toUpperCase();
}

/**
 * A pay grade, or null.
 *
 * Grades run 1 to 20 and nothing else is a grade. "Grade 10" and "10" both
 * give 10, because somebody will type the word.
 */
export function parseGrade(text: string | number | null | undefined): number | null {
  const digits = String(text ?? '').replace(/[^0-9]/g, '');
  if (!digits) return null;
  const n = Number(digits);
  return n >= GRADE_MIN && n <= GRADE_MAX ? n : null;
}

/**
 * The scale that counts.
 *
 * A record may carry two: the scale somebody joined on and the scale they are
 * on now. The CURRENT one wins, and the joining one stands in when there is no
 * other -- which is the common case, since most staff never move scale and the
 * office fills in only one box.
 *
 * This exists as a function, rather than as `payScale || joinScale` written
 * out at each place that needs it, because it was written out at each place
 * once: the form fell back to the joining scale and the staff list did not, so
 * the same record said "basic 24,870" while being typed and showed no basic at
 * all once saved. One rule, one place, both clients.
 */
export function effectiveScale(
  payScale?: string | null,
  joinScale?: string | null,
): Scale | null {
  return parseScale(String(payScale ?? '')) ?? parseScale(String(joinScale ?? ''));
}

/**
 * What a staff record says about somebody's pay, in one line.
 *
 * Shown on the staff list, so a wrong scale is visible without opening the
 * record: "Grade 10 · 16,000 scale · 9 increments · basic 24,870".
 */
export function payLine(p: {
  payGrade?: number | string | null;
  payScale?: string | null;
  joinScale?: string | null;
  increments?: number | string | null;
}): string {
  const bits: string[] = [];

  const grade = parseGrade(p.payGrade);
  if (grade !== null) bits.push(`Grade ${grade}`);

  const scale = effectiveScale(p.payScale, p.joinScale);
  if (scale) bits.push(`${taka(scale.start)} scale`);

  const steps = int(p.increments);
  if (steps > 0) bits.push(`${steps} increment${steps === 1 ? '' : 's'}`);

  if (scale) {
    const basic = basicAfter(scale.start, steps, scale.ceiling);
    if (basic > 0) bits.push(`basic ${taka(basic)}`);
  }

  return bits.join('  ·  ');
}
