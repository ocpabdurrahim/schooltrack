import { useState } from 'react';
import { Link } from 'react-router-dom';
import { backupEverything } from '../data/admin';
import { ALL_COLLECTIONS } from '../data/reset';
import { backupFileName, sheetsFor } from '../data/backupsheet';
import { save, workbookOf } from '../data/xlsx';

/**
 * The whole school as one spreadsheet, a sheet per collection.
 *
 * "Start a new school" already takes a backup, in JSON, because that screen
 * needs a file its own restore can read. This is the same reading for the
 * other reason anybody wants it: to OPEN it. A head teacher who wants last
 * term's fees in a column, or a copy of the roll to hand to somebody who does
 * not have an account, cannot do anything with a JSON file and should not
 * have to ask.
 *
 * It is deliberately not tied to resetting anything. A backup you can only
 * take on the way to deleting everything is one nobody takes until the day
 * they need to have taken it.
 *
 * ADMIN only, and the rules agree: this reads every collection in the school,
 * including members and guardians, so it is the one screen that sees
 * everything at once.
 */
export default function Backup() {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [done, setDone] = useState('');
  const [problem, setProblem] = useState('');

  async function run() {
    setBusy(true);
    setProblem('');
    setDone('');
    try {
      let read = 0;
      const backup = await backupEverything(ALL_COLLECTIONS, (name, n) => {
        read += n;
        setProgress(`Read ${name} (${n})`);
      });
      const sheets = sheetsFor(backup, ALL_COLLECTIONS);
      save(
        backupFileName(backup),
        workbookOf(sheets),
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      setDone(`${read} document(s) across ${ALL_COLLECTIONS.length} sheets.`);
    } catch {
      // The reason is not worth guessing at: either the rules refused an
      // administrator, which is a bug, or the connection went, which is not.
      setProblem('The backup could not be taken. Check the connection and try again.');
    }
    setProgress('');
    setBusy(false);
  }

  return (
    <main className="page">
      <h1>Backup</h1>
      <p className="muted">
        Downloads the whole school as one Excel file, with every table on its
        own sheet.
      </p>

      <section className="card">
        <p>
          The first sheet says which school it is, which database it came from
          and when it was taken. After that there is one sheet per table, named
          as the table is, with a row per record and the record&apos;s id in the
          first column. Empty tables get a sheet too, so you can see that they
          were empty rather than wonder whether they were skipped.
        </p>
        <p className="muted">
          Dates are written in full (2026-12-13T06:24:11Z) so they cannot be
          read the wrong way round. Anything with a structure inside it &mdash;
          a list of papers a teacher takes, for instance &mdash; is written as
          it is stored rather than flattened into something tidier that might
          not mean the same thing.
        </p>

        <button type="button" className="primary" disabled={busy} onClick={run}>
          {busy ? 'Taking the backup\u2026' : 'Download the backup'}
        </button>

        {progress && <p className="muted" aria-live="polite">{progress}</p>}
        {done && <p className="ok" aria-live="polite">Saved. {done}</p>}
        {problem && <p className="error" role="alert">{problem}</p>}
      </section>

      <p className="muted">
        This only reads. To empty the school and start another one, that is{' '}
        <Link to="/setup/reset">Start a new school</Link>, which takes its own
        backup first.
      </p>
    </main>
  );
}
