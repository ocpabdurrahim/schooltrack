/**
 * The figures, the committee and the place, as the street sees them.
 *
 * Every rule here is arithmetic or string tidying, so it is pure and tested.
 * The reads and writes live in publicsite.ts.
 *
 * WHY THESE NUMBERS ARE COPIED AND NOT COUNTED LIVE
 *
 * The public page has no sign-in, and the rules give it exactly five public
 * collections. It cannot read `students` or `staff`, and it must not be able
 * to: "how many children are there" and "here is the list of children" are one
 * query apart, and the second one is a child protection problem. So the office
 * counts the records it can already see and copies the TOTALS across, the same
 * way a notice is copied across. A number on the public page is a published
 * figure, not a live view of the register.
 *
 * The cost of that is the number going stale, which is why it is stored with
 * the day it was counted and shown with it.
 */

export type Figures = {
  students: number;
  teachers: number;
  nonTeaching: number;
  classes: number;
  /** YYYY-MM-DD, the day somebody pressed "count them now". */
  countedOn: string;
};

export const BLANK_FIGURES: Figures = {
  students: 0, teachers: 0, nonTeaching: 0, classes: 0, countedOn: '',
};

export type CommitteeMember = {
  name: string;
  /** "Chairman", "Member Secretary", "Guardian Representative" ... */
  role: string;
};

/** A whole number at or above zero -- anything else becomes zero. */
export function wholeNumber(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(String(value ?? '').trim());
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.floor(n);
}

/** Every figure made a sane whole number, so a stray "12a" cannot reach the page. */
export function tidyFigures(f: Partial<Figures> | null | undefined): Figures {
  return {
    students: wholeNumber(f?.students),
    teachers: wholeNumber(f?.teachers),
    nonTeaching: wholeNumber(f?.nonTeaching),
    classes: wholeNumber(f?.classes),
    countedOn: String(f?.countedOn ?? '').trim(),
  };
}

/**
 * Teaching and non-teaching heads, from the staff records.
 *
 * Somebody who has LEFT is not working here, so they are not counted -- the
 * same rule the staff ID card sheet uses. Somebody ON_LEAVE still is.
 */
export function countStaff(
  staff: { staffType?: string; staffStatus?: string }[],
): { teachers: number; nonTeaching: number } {
  let teachers = 0;
  let nonTeaching = 0;
  for (const s of staff) {
    if (s.staffStatus === 'LEFT') continue;
    if (s.staffType === 'NON_TEACHING') nonTeaching += 1;
    else teachers += 1;   // an unset type is a teacher: it is the common case
  }
  return { teachers, nonTeaching };
}

/** Is there anything here worth printing a strip of figures for? */
export function hasFigures(f: Figures): boolean {
  return f.students > 0 || f.teachers > 0 || f.nonTeaching > 0 || f.classes > 0;
}

/**
 * The committee, ready to store: trimmed, blank rows dropped, order kept.
 *
 * A row with a role but no name is dropped, because a public page listing
 * "Chairman: (blank)" reads as a school with no chairman rather than as a
 * form somebody did not finish.
 */
export function cleanCommittee(members: CommitteeMember[] | null | undefined): CommitteeMember[] {
  return (members ?? [])
    .map((m) => ({ name: String(m?.name ?? '').trim(), role: String(m?.role ?? '').trim() }))
    .filter((m) => m.name !== '');
}

/**
 * A link that is safe to put on a public page.
 *
 * HTTPS only, and parsed rather than pattern-matched. This is the one field on
 * the whole public page that is typed by a person and then rendered as a link,
 * so `javascript:` has to be impossible here rather than unlikely. Anything
 * that is not a well-formed https URL comes back as '' and the page simply
 * leaves the link out.
 */
export function safeLink(raw: string | null | undefined): string {
  const text = String(raw ?? '').trim();
  if (!text) return '';
  try {
    const url = new URL(text);
    return url.protocol === 'https:' ? url.toString() : '';
  } catch {
    return '';
  }
}

/**
 * Where to send somebody who taps the address.
 *
 * A map link the school pasted wins. Failing that, a plain maps search for the
 * address, which needs no key, no embed and no third-party script on the page
 * -- it is an ordinary link that opens whatever map app the phone has.
 */
export function mapLink(pasted: string | null | undefined, address: string): string {
  const safe = safeLink(pasted);
  if (safe) return safe;
  const where = String(address ?? '').trim();
  if (!where) return '';
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(where)}`;
}

/** Slides in the order the school put them in, blanks and broken rows dropped. */
export function orderSlides<T extends { order?: number; jpeg?: string }>(slides: T[]): T[] {
  return slides
    .filter((s) => typeof s.jpeg === 'string' && s.jpeg.startsWith('data:image/'))
    .sort((a, b) => wholeNumber(a.order) - wholeNumber(b.order));
}

/** The next slide along, wrapping at the end. Returns 0 for an empty carousel. */
export function nextIndex(current: number, count: number, step = 1): number {
  if (count <= 0) return 0;
  return (((current + step) % count) + count) % count;
}
