/**
 * The groups a secondary school streams classes 9 and 10 into — the same three
 * the APEX app seeds into its `groups` table (SCI / HUM / BUS), in that order.
 *
 * Classes 6 to 8 have no group at all, which is why every picker built from
 * this list keeps a blank option at the top. A blank group is a real answer
 * here, not a missing one.
 */
export const GROUPS = ['Science', 'Humanities', 'Business Studies'];

/** Spellings that turn up in the office's own lists, as letters only. */
const ALIASES: Record<string, string> = {
  science: 'Science',
  sci: 'Science',
  sciencegroup: 'Science',
  humanities: 'Humanities',
  humanity: 'Humanities',
  hum: 'Humanities',
  arts: 'Humanities',
  art: 'Humanities',
  humanitiesgroup: 'Humanities',
  artsgroup: 'Humanities',
  businessstudies: 'Business Studies',
  business: 'Business Studies',
  businessstudiesgroup: 'Business Studies',
  businessgroup: 'Business Studies',
  bus: 'Business Studies',
  commerce: 'Business Studies',
  commercegroup: 'Business Studies',
};

/**
 * The proper name for a group however somebody wrote it: "sci", "COMMERCE" and
 * "Business group" all land on one of the three above.
 *
 * Anything it does not recognise comes back trimmed but otherwise untouched.
 * That is deliberate — the record belongs to the school, and a group name we
 * have not thought of is likelier to be theirs than to be a mistake.
 */
export function normalGroup(raw: string | null | undefined): string {
  const v = (raw ?? '').trim();
  if (v === '') return '';
  return ALIASES[v.toLowerCase().replace(/[^a-z]/g, '')] ?? v;
}

/**
 * What the group picker offers: the three groups, and after them whatever is
 * already on this record when it is something else.
 *
 * Without that last part, opening an older record in the form and saving it
 * would quietly wipe a group the picker had no option for — the same trap the
 * section picker avoids by keeping retired sections in its list.
 */
export function groupOptions(stored: string | null | undefined): string[] {
  const v = normalGroup(stored);
  const list = [...GROUPS];
  if (v !== '' && !list.includes(v)) list.push(v);
  return list;
}

/**
 * The stream in three letters, for a column on a sheet that has no room for
 * "Business Studies".
 *
 * A tabulation sheet needs it because a slot column headed PHY/CIV holds
 * Physics on one row and Civics on the next, and the mark alone does not say
 * which — the stream does.
 */
export function shortGroup(stored: string | null | undefined): string {
  const v = normalGroup(stored);
  if (v === '') return '';
  if (v === 'Business Studies') return 'Bus';
  return v.slice(0, 3);
}

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';

/**
 * Whether a class streams into groups (Science, Humanities, Business Studies).
 *
 * Classes 9 and 10 (and 11-12 if present) stream; Classes 6 to 8 sit Science
 * and Bangladesh & Global Studies separately as common compulsory subjects.
 * When [className] is omitted or unrecognized, returns true so callers that do
 * not pass a class keep the existing streamed behavior.
 */
export function classUsesStreams(className?: string | null): boolean {
  const raw = (className ?? '').trim();
  if (!raw) return true;
  const ascii = raw.replace(/[০-৯]/g, (ch) => String(BN_DIGITS.indexOf(ch)));
  const numMatch = ascii.match(/\b(\d{1,2})\b/);
  if (numMatch) {
    const level = Number(numMatch[1]);
    if (level >= 1 && level <= 8) return false;
    if (level >= 9) return true;
  }
  if (/ষষ্ঠ|সপ্তম|অষ্টম|পঞ্চম|চতুর্থ|তৃতীয়|দ্বিতীয়|প্রথম/.test(raw) || /\b(VIII|VII|VI|IV|V|III|II|I)\b/i.test(raw)) {
    return false;
  }
  if (/নবম|দশম/.test(raw) || /\b(IX|X|XI|XII)\b/i.test(raw)) {
    return true;
  }
  return true;
}
