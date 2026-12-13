/**
 * The school's records as a workbook, one sheet per collection.
 *
 * backupEverything() in admin.ts already reads every collection; it produces
 * JSON, which is the right shape for restoring a school and the wrong one for
 * looking at it. This turns the same reading into sheets, so a head teacher
 * can open the file, sort a column and count something, without anybody
 * writing an import.
 *
 * THE TWIN IS android/.../data/BackupSheet.kt. Same rules, same tests, both
 * sides. If you change a rule here, change it there.
 *
 * It is a BACKUP, not a report: nothing is dropped to make the page tidy.
 * Every collection gets a sheet even when it is empty, because a missing
 * sheet reads as an export that failed rather than as a collection with
 * nothing in it, and the difference matters when somebody is deciding whether
 * it is safe to wipe the school.
 */

import type { Cell, SheetInput } from './xlsx';

/** One document, as backupEverything() records it. */
export type BackupDoc = { id: string; data: unknown };

/** What backupEverything() returns, as much of it as this file needs. */
export type Backup = {
  school?: string;
  projectId?: string;
  takenAt?: string;
  collections: Record<string, readonly BackupDoc[]>;
};

// ---------------------------------------------------------------------------
// one value -> one cell

/**
 * A Firestore timestamp survives backupEverything() as this shape, not as a
 * Date: the JSON has to cross a file and come back, so the type is written
 * down beside the value.
 */
function timestampIso(value: Record<string, unknown>): string | null {
  if (value.__type !== 'timestamp') return null;
  return typeof value.iso === 'string' ? value.iso : null;
}

/**
 * ISO, not a prettier local format. A backup is read by a person today and
 * possibly by a restore tomorrow, and "13/12/2026 06:24" is ambiguous to the
 * second reader and to half the first ones. ISO sorts correctly as text in a
 * spreadsheet, which is the only sorting anybody will do to it.
 *
 * Numbers stay NUMBERS so a column of fees can be summed where it sits.
 * Everything nested becomes JSON rather than something friendlier: a joined
 * list reads better right up to the first value containing the separator, and
 * then it reads wrong with no way to tell.
 */
export function cellOf(value: unknown): Cell {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? value : String(value);
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return JSON.stringify(value);
  if (typeof value === 'object') {
    const iso = timestampIso(value as Record<string, unknown>);
    if (iso !== null) return iso;
    return JSON.stringify(value);
  }
  return String(value);
}

// ---------------------------------------------------------------------------
// documents -> rows

/**
 * Every field name any document in the collection carries, with `id` first.
 *
 * SORTED, not first-seen. Firestore hands documents back in whatever order it
 * likes, so a first-seen order would shuffle the columns between two exports
 * of the same unchanged school -- and the first thing anybody does with two
 * backups is compare them.
 */
export function columnsFor(docs: readonly BackupDoc[]): string[] {
  const keys = new Set<string>();
  for (const d of docs) {
    if (d.data && typeof d.data === 'object' && !Array.isArray(d.data)) {
      for (const k of Object.keys(d.data as Record<string, unknown>)) keys.add(k);
    }
  }
  return ['id', ...[...keys].sort()];
}

/** The header row, then one row per document, in the order they were read. */
export function rowsFor(docs: readonly BackupDoc[]): Cell[][] {
  const columns = columnsFor(docs);
  const rows: Cell[][] = [columns];
  for (const d of docs) {
    const data = (d.data && typeof d.data === 'object' && !Array.isArray(d.data)
      ? d.data : {}) as Record<string, unknown>;
    rows.push(columns.map((c) => (c === 'id' ? d.id : cellOf(data[c]))));
  }
  return rows;
}

// ---------------------------------------------------------------------------
// sheet names

/** Excel will not have these in a sheet name, whatever you think of that. */
const FORBIDDEN = /[[\]:*?/\\]/g;

/**
 * A name Excel will actually open the file with.
 *
 * Thirty-one characters, none of []:*?/\, never blank, and never the same as
 * a sheet already in the book -- Excel does not report which rule you broke,
 * it reports that the file is corrupt. Every collection here is short safe
 * camelCase, so none of this fires today; it fires the day somebody adds a
 * collection with a slash in it and cannot work out why the backup will not
 * open.
 */
export function sheetTitles(names: readonly string[]): string[] {
  const used = new Set<string>();
  return names.map((raw) => {
    const base = (raw.replace(FORBIDDEN, '-').trim() || 'sheet').slice(0, 31);
    if (!used.has(base.toLowerCase())) {
      used.add(base.toLowerCase());
      return base;
    }
    for (let n = 2; ; n += 1) {
      const suffix = `~${n}`;
      const candidate = base.slice(0, 31 - suffix.length) + suffix;
      if (!used.has(candidate.toLowerCase())) {
        used.add(candidate.toLowerCase());
        return candidate;
      }
    }
  });
}

// ---------------------------------------------------------------------------
// the workbook

/**
 * The first sheet says what the file IS.
 *
 * Two schools look identical once the rows are out of context, and a backup
 * restored into the wrong school is the worst thing this feature could cause.
 * So the school, the project it came from and the moment it was taken are the
 * first thing anybody opening the file sees, followed by how many documents
 * each collection held -- which is also the quickest way to notice that a
 * collection somebody expected to be full is empty.
 */
export function summaryRows(backup: Backup, names: readonly string[]): Cell[][] {
  const rows: Cell[][] = [
    ['SchoolTrack backup'],
    ['School', backup.school ?? ''],
    ['Firebase project', backup.projectId ?? ''],
    ['Taken', backup.takenAt ?? ''],
    [],
    ['Collection', 'Documents'],
  ];
  let total = 0;
  for (const name of names) {
    const n = backup.collections[name]?.length ?? 0;
    total += n;
    rows.push([name, n]);
  }
  rows.push([]);
  rows.push(['Total', total]);
  return rows;
}

/**
 * Every collection as a sheet, the summary first.
 *
 * `names` decides the order and the membership, so the caller passes
 * ALL_COLLECTIONS and the backup covers exactly what "Start a new school"
 * would clear -- the two lists cannot drift apart without somebody noticing,
 * which is the point of taking it from there rather than from the keys of
 * whatever happened to be read.
 */
export function sheetsFor(backup: Backup, names: readonly string[]): SheetInput[] {
  const titles = sheetTitles(['Backup', ...names]);
  const sheets: SheetInput[] = [{ name: titles[0], rows: summaryRows(backup, names) }];
  names.forEach((name, i) => {
    sheets.push({ name: titles[i + 1], rows: rowsFor(backup.collections[name] ?? []) });
  });
  return sheets;
}

/** What to call the file. Dated, because nobody keeps only one backup. */
export function backupFileName(backup: Backup): string {
  const day = (backup.takenAt ?? '').slice(0, 10) || 'undated';
  return `schooltrack-${backup.school || 'school'}-${day}.xlsx`;
}
