/**
 * What counts as a match when somebody types in the student search box.
 *
 * The box accepts three different things at once -- a name, a roll number, a
 * registration number -- so the rule for each has to be chosen deliberately,
 * and the choice is this:
 *
 *   a NAME is matched LOOSELY, anywhere in the name, because that is how
 *   people look for a name: half of one, the bit they can remember, the
 *   spelling they think it is.
 *
 *   every IDENTIFIER -- roll, registration number, student id -- is matched
 *   EXACTLY, because an identifier is a thing you have in front of you and
 *   copy out in full, and because a loose identifier swamps everything else.
 *
 * That second rule is here because of a real bug. The registration number used
 * to be matched loosely, like the name. One section's registration numbers are
 * a dense consecutive block of six-digit numbers, so typing a single digit --
 * meaning a roll -- matched almost every child in the section, because every
 * one of those numbers contains that digit somewhere. The section next to it
 * had no registration numbers at all, so the same search looked perfect there,
 * which is exactly how it was reported: works in one class but not the other.
 * A loose match on a dense numeric identifier is not a search, it is a way of
 * returning the whole class.
 *
 * Pure, so the web and the phone can be read side by side and seen to agree.
 * The Kotlin twin is android/.../data/StudentSearch.kt and the SAME cases are
 * tested on both.
 */

/** A student, as far as searching is concerned. */
export type SearchableStudent = {
  studentId: string;
  fullName?: string;
  rollNo?: number | string | null;
  regNo?: string | null;
};

/** What was typed, ready to compare: trimmed and folded. */
export function searchNeedle(text: string): string {
  return text.trim().toLowerCase();
}

/** An identifier matches only when it is the whole thing, folded and trimmed. */
function sameId(value: unknown, needle: string): boolean {
  if (value === undefined || value === null) return false;
  const v = String(value).trim().toLowerCase();
  return v !== '' && v === needle;
}

/**
 * Does this student match what was typed?
 *
 * An empty box matches everybody -- the list is then just the section.
 *
 * Note the `?? ''` on the name. A student record with no name at all used to
 * throw here, and because the throw happened inside the filter it took the
 * whole search down and the page showed "Could not read the student list."
 * One bad row should cost you that row, not the search.
 */
export function matchesStudent(s: SearchableStudent, needle: string): boolean {
  if (!needle) return true;

  // the name, loosely
  if ((s.fullName ?? '').toLowerCase().includes(needle)) return true;

  // the identifiers, exactly
  return sameId(s.rollNo, needle)
    || sameId(s.studentId, needle)
    || sameId(s.regNo, needle);
}
