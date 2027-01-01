import { useState } from 'react';
import { Link } from 'react-router-dom';
import { backupEverything } from '../data/admin';
import { ALL_COLLECTIONS } from '../data/reset';
import { backupFileName, sheetsFor } from '../data/backupsheet';
import { save, workbookOf } from '../data/xlsx';
import { bi, fmtNum, tr, useLang } from '../i18n';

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
  const lang = useLang();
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
        setProgress(bi(`Read ${name} (${n})`, `${name} পড়া হয়েছে (${fmtNum(n, lang)})`, lang));
      });
      const sheets = sheetsFor(backup, ALL_COLLECTIONS);
      save(
        backupFileName(backup),
        workbookOf(sheets),
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      setDone(bi(
        `${read} document(s) across ${ALL_COLLECTIONS.length} sheets.`,
        `${fmtNum(ALL_COLLECTIONS.length, lang)}টি শিটে মোট ${fmtNum(read, lang)}টি ডকুমেন্ট।`,
        lang,
      ));
    } catch {
      // The reason is not worth guessing at: either the rules refused an
      // administrator, which is a bug, or the connection went, which is not.
      setProblem(bi(
        'The backup could not be taken. Check the connection and try again.',
        'ব্যাকআপ নেওয়া যায়নি। ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।',
        lang,
      ));
    }
    setProgress('');
    setBusy(false);
  }

  return (
    <main className="page">
      <h1>{tr('Backup', lang)}</h1>
      <p className="muted">
        {tr('the whole school as one Excel file', lang)}
      </p>

      <section className="card">
        <p>
          {bi(
            "The first sheet says which school it is, which database it came from and when it was taken. After that there is one sheet per table, named as the table is, with a row per record and the record's id in the first column. Empty tables get a sheet too, so you can see that they were empty rather than wonder whether they were skipped.",
            'প্রথম শিটে বিদ্যালয়ের নাম, ডাটাবেসের তথ্য এবং ব্যাকআপ নেওয়ার সময় লেখা থাকে। এরপর প্রতিটি টেবিলের জন্য টেবিলের নামে একটি করে আলাদা শিট থাকে, প্রতি সারিতে একটি রেকর্ড এবং প্রথম কলামে রেকর্ডের আইডি থাকে। ফাঁকা টেবিলের জন্যও শিট তৈরি হয়, যাতে বোঝা যায় তা খালি ছিল।',
            lang,
          )}
        </p>
        <p className="muted">
          {bi(
            'Dates are written in full (2026-12-13T06:24:11Z) so they cannot be read the wrong way round. Anything with a structure inside it — a list of papers a teacher takes, for instance — is written as it is stored rather than flattened into something tidier that might not mean the same thing.',
            'তারিখগুলো পূর্ণ ফরম্যাটে (2026-12-13T06:24:11Z) লেখা হয় যাতে দিন-মাস বুঝতে ভুল না হয়। জটিল কাঠামোর তথ্য — যেমন শিক্ষকের নির্ধারিত বিষয়ের তালিকা — মূল সংরক্ষিত রূপেই রাখা হয়।',
            lang,
          )}
        </p>

        <button type="button" className="primary" disabled={busy} onClick={run}>
          {busy
            ? bi('Taking the backup\u2026', 'ব্যাকআপ তৈরি হচ্ছে…', lang)
            : bi('Download the backup', 'ব্যাকআপ ডাউনলোড করুন', lang)}
        </button>

        {progress && <p className="muted" aria-live="polite">{progress}</p>}
        {done && <p className="ok" aria-live="polite">{bi('Saved.', 'সংরক্ষিত হয়েছে।', lang)} {done}</p>}
        {problem && <p className="error" role="alert">{problem}</p>}
      </section>

      <p className="muted">
        {lang === 'bn' ? (
          <>এখানে শুধু তথ্য পড়া হয়, কিছু মুছে ফেলা হয় না। পুরো বিদ্যালয় খালি করে নতুন করে শুরু করতে চাইলে <Link to="/setup/reset">নতুন বিদ্যালয় শুরু করুন</Link> পাতায় যান, যেখানে আগে নিজস্ব ব্যাকআপ নেওয়া হয়।</>
        ) : (
          <>This only reads. To empty the school and start another one, that is{' '}
            <Link to="/setup/reset">Start a new school</Link>, which takes its own
            backup first.</>
        )}
      </p>
    </main>
  );
}
