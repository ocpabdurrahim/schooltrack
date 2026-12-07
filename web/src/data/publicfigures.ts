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

// ---------------------------------------------------------------------------
// the staff, as the street sees them
//
// A staff record holds a national ID number, a bank account, a pay grade, a
// mobile number and a date of birth. The `staff` collection is readable by
// ADMIN, ACCOUNTS and OFFICE and by nobody else, and `publicStaff` is readable
// by the whole internet. Those two facts are only safe together because the
// public document is BUILT FIELD BY FIELD below, never copied and trimmed.
//
// That distinction is the whole safety argument. Copy-then-delete fails open:
// add `nidNumber` to the staff record next year, forget to delete it here, and
// it is on the public page the next time somebody presses publish. Build-by-
// naming fails closed: a field nobody named simply never arrives.
//
// firestore.rules says the same thing a second time with hasOnly(), so an
// honest mistake in this file still cannot write a forbidden field.

/** The only keys that may ever exist on a publicStaff document.
 *  firestore.rules enforces this same list -- keep the two in step. */
export const PUBLIC_STAFF_KEYS = [
  'name', 'nameBn', 'designation', 'subject', 'group', 'order', 'jpeg', 'updatedAt',
] as const;

export type PublicStaffMember = {
  /** The staff id. It is the document id, not a stored field. */
  staffId: string;
  name: string;
  nameBn?: string;
  designation?: string;
  subject?: string;
  group: 'TEACHING' | 'NON_TEACHING';
  order: number;
  /** A JPEG data URL, present only where the school published a photograph. */
  jpeg?: string;
};

/** What actually gets written: the member without its document id. */
export type PublicStaffFields = Omit<PublicStaffMember, 'staffId'>;

/** The shape this reads FROM. Deliberately narrow: naming only these fields in
 *  the parameter type means a new sensitive field on StaffRow cannot be picked
 *  up here by accident later. */
type StaffSource = {
  fullName?: string;
  fullNameBn?: string;
  designation?: string;
  subjectName?: string;
  staffType?: string;
  staffStatus?: string;
};

const text = (v: unknown): string => String(v ?? '').trim();

/**
 * The job and the subject, prised apart.
 *
 * The staff register was typed by people over years, and the subject ended up
 * wherever there was room for it. All four of these are in the real register:
 *
 *   designation "Assistant Teacher [English]"  subject "English"
 *   designation "Assistant Teacher"            subject "[Mathematics]"
 *   designation "Assistant Teacher [Science]"  subject ""
 *   designation "Assistant Teacher"            subject ""
 *
 * A parent reading the page wants "Assistant Teacher" and "English", not
 * "Assistant Teacher [English]" followed by "English" again. So a trailing
 * bracket on the designation is treated as the subject it plainly is, the
 * subject field is unwrapped if somebody bracketed that too, and the field
 * wins over the bracket when both say something.
 *
 * This runs at the COPY step rather than on the staff record itself: the
 * brackets may well mean something in the office's own register, and this
 * page has no business rewriting it. It only decides what gets published.
 */
export function splitSubject(
  designation: string | undefined,
  subject: string | undefined,
): { designation: string; subject: string } {
  const whole = text(designation);
  // A trailing [...] is a subject, not part of a job title.
  const bracketed = /^(.*?)\s*\[([^[\]]*)\]\s*$/.exec(whole);
  const fromTitle = bracketed ? text(bracketed[2]) : '';
  const job = bracketed ? text(bracketed[1]) : whole;
  // The subject field may itself have arrived wrapped in brackets.
  const given = text(text(subject).replace(/^\[\s*/, '').replace(/\s*\]$/, ''));
  return { designation: job, subject: given || fromTitle };
}

/**
 * One staff record reduced to what a stranger may see.
 *
 * Built by naming each field. Anything not named here -- nid, bankAccount,
 * mobileNo, dob, payScale, indexNo, address -- cannot appear in the result,
 * whatever the input holds. An empty optional field is left out altogether
 * rather than stored as '', so the document carries only what it has.
 */
export function toPublicStaff(
  row: StaffSource,
  opts: { order: number; jpeg?: string },
): PublicStaffFields {
  const out: PublicStaffFields = {
    name: text(row.fullName),
    group: row.staffType === 'NON_TEACHING' ? 'NON_TEACHING' : 'TEACHING',
    order: wholeNumber(opts.order),
  };
  const nameBn = text(row.fullNameBn);
  if (nameBn) out.nameBn = nameBn;
  const { designation, subject } = splitSubject(row.designation, row.subjectName);
  if (designation) out.designation = designation;
  if (subject) out.subject = subject;
  // A photograph only when one was passed in, and only if it really is one.
  if (typeof opts.jpeg === 'string' && opts.jpeg.startsWith('data:image/jpeg;base64,')) {
    out.jpeg = opts.jpeg;
  }
  return out;
}

/** Somebody the school would list first. Matches English and Bangla titles. */
export function isHeadTeacher(designation: string | undefined): boolean {
  const d = text(designation).toLowerCase();
  if (!d) return false;
  if (d.includes('assistant head') || d.includes('asst head')) return false;
  return d.includes('head teacher') || d.includes('headmaster')
    || d.includes('head master') || d.includes('principal')
    || text(designation).includes('প্রধান');  // প্রধান
}

/**
 * The order a school would read its own staff list in: the head teacher first,
 * then whatever order the office put them in, then by name so that two people
 * with the same order number do not swap places between page loads.
 */
export function sortForDisplay<T extends { name: string; designation?: string; order?: number }>(
  rows: T[],
): T[] {
  return [...rows].sort((a, b) => {
    const headA = isHeadTeacher(a.designation) ? 0 : 1;
    const headB = isHeadTeacher(b.designation) ? 0 : 1;
    if (headA !== headB) return headA - headB;
    const orderA = wholeNumber(a.order);
    const orderB = wholeNumber(b.order);
    if (orderA !== orderB) return orderA - orderB;
    return a.name.localeCompare(b.name);
  });
}

/** The published staff split into the two groups the page shows, each sorted.
 *  A member with no name is dropped: the page must never print an empty card. */
export function groupPublicStaff(
  members: PublicStaffMember[] | null | undefined,
): { teaching: PublicStaffMember[]; nonTeaching: PublicStaffMember[] } {
  const usable = (members ?? []).filter((m) => text(m?.name) !== '');
  return {
    teaching: sortForDisplay(usable.filter((m) => m.group !== 'NON_TEACHING')),
    nonTeaching: sortForDisplay(usable.filter((m) => m.group === 'NON_TEACHING')),
  };
}

/** Anybody still working here, in the order the public list should show them.
 *  Whoever has LEFT is not on the staff of the school, so they are not offered. */
export function publishableStaff<T extends StaffSource>(staff: T[]): T[] {
  return (staff ?? [])
    .filter((s) => s?.staffStatus !== 'LEFT')
    .sort((a, b) => {
      const headA = isHeadTeacher(a.designation) ? 0 : 1;
      const headB = isHeadTeacher(b.designation) ? 0 : 1;
      if (headA !== headB) return headA - headB;
      return text(a.fullName).localeCompare(text(b.fullName));
    });
}

// ---------------------------------------------------------------------------
// has the page gone stale?
//
// Publishing COPIES the register, so the moment somebody corrects a staff
// record the published card still says the old thing -- silently, and for as
// long as it takes a person to remember to press publish again. This works out
// what has drifted apart, so the admin screen can say so out loud.
//
// It compares the WORDING, not the timestamps. Pressing Save on a staff form
// without changing anything moves `updatedAt` and would raise a false alarm;
// comparing the fields themselves cannot. The cost of that choice is that a
// swapped PHOTOGRAPH goes unnoticed -- photographs are deliberately read only
// at publish time, being the better part of a megabyte each -- so this reports
// wording, never faces.
//
// It describes the page AS PUBLISHED. Somebody unticked on the screen but not
// yet saved is not drift: the tick boxes already say what is about to happen.

export type StaffDrift = {
  /** Published, still on the staff, but the register now says something else. */
  changed: { staffId: string; name: string }[];
  /** Published, but no longer anywhere in the publishable register. */
  departed: { staffId: string; name: string }[];
};

/** The wording of one card, a missing field and an empty one treated alike.
 *  NUL-joined, so that no value can imitate a field boundary. */
function cardWording(m: {
  name?: string; nameBn?: string; designation?: string; subject?: string; group?: string;
}): string {
  return [
    text(m.name), text(m.nameBn), text(m.designation), text(m.subject),
    m.group === 'NON_TEACHING' ? 'NON_TEACHING' : 'TEACHING',
  ].join('\u0000');
}

/**
 * What the public page says that the register no longer agrees with.
 *
 * `register` is the PUBLISHABLE staff -- what publishableStaff() returns -- so
 * anybody who has left is already absent from it, and their published card
 * comes back as `departed`. That is the staleness that matters most: a teacher
 * who has gone is still being shown to the street as working here.
 */
export function staffDrift(
  register: (StaffSource & { staffId: string })[] | null | undefined,
  published: PublicStaffMember[] | null | undefined,
): StaffDrift {
  const live = new Map((register ?? []).map((r) => [r.staffId, r]));
  const changed: StaffDrift['changed'] = [];
  const departed: StaffDrift['departed'] = [];

  for (const card of published ?? []) {
    const row = live.get(card.staffId);
    if (!row) {
      departed.push({ staffId: card.staffId, name: text(card.name) });
      continue;
    }
    if (cardWording(toPublicStaff(row, { order: 0 })) !== cardWording(card)) {
      changed.push({ staffId: card.staffId, name: text(row.fullName) || text(card.name) });
    }
  }

  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
  return { changed: changed.sort(byName), departed: departed.sort(byName) };
}

/** Is there anything here for the admin screen to warn about? */
export function hasDrift(d: StaffDrift): boolean {
  return d.changed.length > 0 || d.departed.length > 0;
}
