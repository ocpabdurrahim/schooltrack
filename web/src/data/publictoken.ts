/**
 * How a public result is addressed.
 *
 * The public result page has no login, so the rules cannot ask WHO is reading
 * -- only WHAT is being read. The address itself is therefore the credential.
 * A published result is stored under a SHA-256 of the exam, the class, the
 * roll number, and one thing the child's own family is likely to know and a
 * stranger is not: their date of birth, or their registration number.
 *
 * Firestore allows `get` on that collection and refuses `list`, so a document
 * can be fetched by anyone who can NAME it while the collection itself cannot
 * be walked, counted or scraped. Naming it means knowing the birth date.
 *
 * Both halves of the feature live in this one file so they cannot drift
 * apart: the admin writes a result under storedSecrets(student), the public
 * page looks it up with inputCandidates(whatWasTyped). If those two ever
 * disagreed about what "5/3/2012" means, every lookup would fail silently and
 * the page would say "no result found" to a child whose result is right
 * there.
 */

/** Letters and digits only, folded down: "2026-1234" and "2026 1234" agree. */
export function canonCode(raw: string | null | undefined): string {
  return (raw ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');
}

/**
 * A birth date as YYYY-MM-DD, or null if that is not a date.
 *
 * Three spellings reach this: the stored value is ISO (2012-03-05), while a
 * parent types what they write on a form, which here is day first
 * (5/3/2012). A four-digit field decides which end the year is on, so
 * 2012-03-05 and 05-03-2012 both land on the same answer and no guess is
 * needed. A two-digit year is refused rather than guessed at.
 *
 * The round trip through Date is what rejects 31 February: the parts can look
 * reasonable one at a time and still not be a day.
 */
export function canonDate(raw: string | null | undefined): string | null {
  const parts = (raw ?? '').trim().match(/^(\d{1,4})[-/.](\d{1,2})[-/.](\d{1,4})$/);
  if (!parts) return null;

  let year: number;
  let month: number;
  let day: number;
  if (parts[1].length === 4) {
    year = +parts[1]; month = +parts[2]; day = +parts[3];
  } else if (parts[3].length === 4) {
    day = +parts[1]; month = +parts[2]; year = +parts[3];
  } else {
    return null;
  }
  if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const back = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(back.getTime())) return null;
  if (back.getUTCFullYear() !== year) return null;
  if (back.getUTCMonth() + 1 !== month) return null;
  if (back.getUTCDate() !== day) return null;
  return iso;
}

/**
 * The secrets a student can be found by, tagged so they cannot collide.
 *
 * The tag matters: without it a registration number of 20120305 and a birth
 * date of 2012-03-05 would hash to the same address, and one child's result
 * would answer to another child's number.
 *
 * A student with neither cannot be published at all, and the admin screen
 * says so by name rather than quietly skipping them.
 */
export function storedSecrets(
  student: { dob?: string | null; regNo?: string | null },
): string[] {
  const out: string[] = [];
  const date = canonDate(student.dob);
  if (date) out.push(`d:${date}`);
  const code = canonCode(student.regNo);
  if (code) out.push(`r:${code}`);
  return out;
}

/**
 * What a typed answer might have meant: at most a date and a code.
 *
 * One box is asked for, not two, because a parent holding a birth
 * certificate should not first have to decide which kind of thing they are
 * holding. A date also yields a code candidate ("5/3/2012" -> "532012") which
 * simply matches nothing; the cost of that is one extra get.
 */
export function inputCandidates(raw: string | null | undefined): string[] {
  const out: string[] = [];
  const date = canonDate(raw);
  if (date) out.push(`d:${date}`);
  const code = canonCode(raw);
  if (code && !out.includes(`r:${code}`)) out.push(`r:${code}`);
  return out;
}

/**
 * The document id a result is stored under.
 *
 * The school id is in the hash so one school's addresses can never answer in
 * another's collection, and the parts are joined with a separator no field
 * can contain, so ("12", "3") and ("1", "23") stay different addresses.
 */
export async function resultToken(p: {
  schoolId: string;
  examId: string;
  classId: string;
  rollNo: number;
  secret: string;
}): Promise<string> {
  const text = [p.schoolId, p.examId, p.classId, String(p.rollNo), p.secret].join('\u001f');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
