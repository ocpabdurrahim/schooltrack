/**
 * Emptying the school from inside the app, to start a new one.
 *
 * There is a script for this too (tools/reset-school.mjs), and it stays: it
 * runs with the service account, from one computer, and can reach collections
 * the rules will never open. This is the same operation for somebody who does
 * not have a terminal.
 *
 * TWO THINGS MAKE IT DIFFERENT FROM THE SCRIPT, and both are in the rules.
 *
 * The first is that deleting is otherwise impossible here. Every
 * `allow write: ... && stamped()` refuses a delete, because a delete carries
 * no request.resource to stamp, and payments says outright that a receipt is
 * never deleted. A button that empties the school needs those opened.
 *
 * The second is how far they are opened: NOT permanently. An ADMIN arms the
 * reset, which writes settings/reset, and the rules allow deletes only while
 * that document says armed and is less than fifteen minutes old. Outside that
 * window the database is exactly as locked as it was before this feature
 * existed — a stray session, a bug in some future screen, or a stolen token
 * cannot delete a receipt, because arming is itself a deliberate write that
 * leaves a record.
 *
 * THE LIST BELOW IS WRITTEN OUT BY HAND, and that is the one thing to
 * remember when adding a collection. A browser cannot ask Firestore what
 * collections exist — listCollections() is the Admin SDK only — so a
 * collection that is not named here is simply not cleared, and the school
 * would start again with last year's records still in it. The script has no
 * such blind spot: it clears whatever it finds. Add new collections to both.
 *
 * This file has a twin: android/.../data/Reset.kt.
 */

/**
 * Every collection this app stores under a school.
 *
 * Kept in one place so the reset, and anybody auditing it, can see the whole
 * database at once.
 *
 * THIS LIST IS THE RESET. A browser cannot ask Firestore what collections
 * exist, so a collection left out of it is not "missed" -- it is silently
 * never cleared, and the next school starts with the last one's records
 * sitting in it. The public page spent a long time in exactly that state:
 * every `public*` collection was absent, so "Start a new school" left the
 * old school's notices, photographs, staff names and shared result slips
 * live on the internet under the new school's address. `staffPhotos` was
 * missing for the same reason. They are all here now.
 *
 * `reports` is the one deliberate omission. It is written by a Cloud
 * Function with the Admin SDK and carries `allow write: if false`, so a
 * client delete is refused by the database -- listing it here would make
 * every reset end in a failure it could never get past. If that collection
 * ever needs emptying, it needs emptying server-side.
 *
 * To check this list against the rules:
 *   grep "^      match /" firebase/firestore.rules
 */
export const ALL_COLLECTIONS = [
  'attendance',
  'attendanceMarks',
  'classes',
  'counters',
  'courseSignups',
  'discounts',
  'documents',
  'exams',
  'expenseHeads',
  'expenses',
  'feeHeads',
  'feeStructure',
  'guardians',
  'holidays',
  'integrations',
  'joinRequests',
  'members',
  'payments',
  'publicBatches',
  'publicCourses',
  'publicEvents',
  'publicExams',
  'publicInfo',
  'publicNotices',
  'publicResults',
  'publicSlides',
  'publicStaff',
  'results',
  'salaryPayments',
  'salaryStructure',
  'settings',
  'staff',
  'staffPhotos',
  'studentPhotos',
  'students',
  'subjects',
] as const;

/**
 * Kept by every mode: who the school is, who may get in, and the keys.
 *
 * `members` holds the only grant of access there is — signing in gives
 * nothing by itself — so a reset that cleared it would lock the school out of
 * its own app with no way back except a service account. `settings` carries
 * the school's name, which the confirmation is typed against, and the armed
 * flag this very reset runs on. `integrations` is the Gemini key: it belongs
 * to the school, it costs money, and re-pasting it is a nuisance rather than
 * a safeguard.
 */
export const ALWAYS_KEPT = ['members', 'settings', 'integrations'];

/**
 * Also kept by 'records': the school's shape rather than its history.
 *
 * The "it is July and last year is over" reset. The classes, the subjects,
 * what things cost and who teaches stay; the children, their marks, their
 * attendance and their money go.
 *
 * The public page splits the same way, along the same seam. What DESCRIBES
 * the school is kept -- its own card, its staff and their photographs, its
 * photographs of itself, and the courses and batches it offers. What belongs
 * to the year that just ended goes: notices, events, shared exam routines,
 * the public result slips, and the course signups.
 *
 * Signups go in BOTH modes on purpose, and they are the one entry here worth
 * arguing about. Every other thing cleared is the school's own record of its
 * own year. A signup is a stranger's name and mobile number, given to ask
 * about a course that school may no longer run -- so the reset that ends the
 * year is the right moment for it to stop being kept.
 */
export const SETUP = [
  'classes',
  'subjects',
  'feeHeads',
  'feeStructure',
  'expenseHeads',
  'holidays',
  'staff',
  'staffPhotos',
  'salaryStructure',
  'publicInfo',
  'publicStaff',
  'publicSlides',
  'publicCourses',
  'publicBatches',
];

export type ResetMode = 'all' | 'records';

export type Plan = { mode: ResetMode; clear: string[]; keep: string[] };

/** Which collections a mode clears, and which it leaves alone. */
export function planFor(mode: ResetMode): Plan {
  const kept = mode === 'records' ? [...ALWAYS_KEPT, ...SETUP] : ALWAYS_KEPT;
  const names = [...ALL_COLLECTIONS].sort();
  return {
    mode,
    clear: names.filter((n) => !kept.includes(n)),
    keep: names.filter((n) => kept.includes(n)),
  };
}

/**
 * The confirmation. The school's own name, typed, exactly.
 *
 * Not "yes" and not "y": the point is to be a sentence you cannot produce by
 * leaning on the keyboard, and one that names WHICH school is about to be
 * emptied. Case and surrounding space are forgiven because they are typing
 * slips, not doubts about intent.
 */
export function confirms(typed: string, schoolName: string): boolean {
  const tidy = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
  return tidy(schoolName) !== '' && tidy(typed) === tidy(schoolName);
}

/** How long the rules let deletes through once a reset is armed. */
export const ARMED_FOR_MINUTES = 15;

/** A collection that was meant to be cleared and still has documents in it. */
export type Leftover = { name: string; count: number };

/**
 * What is STILL THERE after a reset says it finished.
 *
 * Counted from the database again, not worked out from what the deleting
 * loop thought it did. A batch that was refused — the armed window ran out,
 * the connection dropped, a rule said no — leaves documents behind, and
 * every one of them is a record the new school starts with and nobody is
 * expecting. Reporting success from a loop that finished without throwing is
 * reporting the absence of an exception, which is not the same thing.
 */
export function stillThere(
  counts: Record<string, number>,
  cleared: readonly string[],
): Leftover[] {
  return cleared
    .filter((name) => (counts[name] ?? 0) > 0)
    .map((name) => ({ name, count: counts[name] }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** "students (78) and results (36)" — for telling somebody what to look at. */
export function leftoverList(left: readonly Leftover[]): string {
  const parts = left.map((l) => `${l.name} (${l.count})`);
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}
