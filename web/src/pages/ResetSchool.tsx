import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  armReset,
  backupEverything,
  clearCollections,
  countCollections,
  disarmReset,
  getSettings,
} from '../data/admin';
import {
  ALL_COLLECTIONS,
  ARMED_FOR_MINUTES,
  type Leftover,
  type ResetMode,
  confirms,
  leftoverList,
  planFor,
  stillThere,
} from '../data/reset';
import { bi, fmtNum, useLang } from '../i18n';

/**
 * Empty the school and start another one.
 *
 * The most dangerous screen in the app, so it is built the way the script in
 * tools/ is, and in the same order:
 *
 *   1. Show what would go, counted from the database, before anything.
 *   2. Download the whole school first — every collection, not only the ones
 *      being cleared — in the format the script's --restore reads.
 *   3. Make the school's own name be typed. Not "yes": the point is a
 *      sentence you cannot produce by leaning on the keyboard.
 *   4. Only then arm the fifteen-minute window the rules need, delete, and
 *      shut the window again.
 *
 * The backup is not a flag. The wipe does not begin until the file has been
 * saved, because a reset without an undo is one slip away from a school's
 * records being gone — which is not hypothetical here.
 */
export default function ResetSchool() {
  const lang = useLang();
  const [mode, setMode] = useState<ResetMode>('records');
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  const [schoolName, setSchoolName] = useState('');
  const [typed, setTyped] = useState('');
  const [backedUp, setBackedUp] = useState('');
  const [done, setDone] = useState<string[]>([]);
  const [busy, setBusy] = useState(true);
  const [finished, setFinished] = useState(false);
  const [left, setLeft] = useState<Leftover[]>([]);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const [settings, c] = await Promise.all([
          getSettings(),
          countCollections(ALL_COLLECTIONS),
        ]);
        setSchoolName(settings?.instituteName ?? '');
        setCounts(c);
      } catch {
        setProblem(bi(
          'Could not read the school. Only an administrator may do this.',
          'বিদ্যালয়ের তথ্য পড়া যায়নি। কেবল অ্যাডমিন এই কাজটি করতে পারেন।',
          lang,
        ));
      } finally {
        setBusy(false);
      }
    })();
  }, []);

  const plan = planFor(mode);
  const going = counts ? plan.clear.reduce((n, name) => n + (counts[name] ?? 0), 0) : 0;
  const staying = counts ? plan.keep.reduce((n, name) => n + (counts[name] ?? 0), 0) : 0;

  async function download() {
    setBusy(true); setProblem('');
    try {
      const backup = await backupEverything(ALL_COLLECTIONS);
      const name = `schooltrack-backup-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.json`;
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }),
      );
      const a = document.createElement('a');
      a.href = url; a.download = name; a.click();
      URL.revokeObjectURL(url);
      const kept = Object.values(backup.collections).reduce((n, r) => n + r.length, 0);
      setBackedUp(bi(
        `${name} — ${kept} document${kept === 1 ? '' : 's'}`,
        `${name} — ${fmtNum(kept, lang)}টি ডকুমেন্ট`,
        lang,
      ));
    } catch {
      setProblem(bi(
        'The backup could not be read, so nothing was deleted.',
        'ব্যাকআপ তৈরি করা যায়নি, তাই কোনো কিছুই মুছে ফেলা হয়নি।',
        lang,
      ));
    } finally {
      setBusy(false);
    }
  }

  async function wipe() {
    setBusy(true); setProblem(''); setDone([]); setLeft([]);
    try {
      await armReset();
      await clearCollections(plan.clear, (name, removed) => {
        setDone((d) => [...d, `${name} — ${fmtNum(removed, lang)}`]);
      });

      // COUNTED AGAIN, from the database. A loop that finished without
      // throwing has shown only that nothing threw: a batch refused because
      // the window ran out, or the connection dropped, leaves documents
      // behind, and every one of them is a record the new school starts with
      // and nobody is expecting.
      const after = await countCollections(ALL_COLLECTIONS);
      setCounts(after);
      const remaining = stillThere(after, plan.clear);
      setLeft(remaining);
      setFinished(remaining.length === 0);
    } catch {
      setProblem(bi(
        'Some of it was refused and the rest was left alone. The window may have run out — read the list below, then start again.',
        'কিছু অংশ মুছে ফেলা যায়নি এবং বাকি অংশ অপরিবর্তিত আছে। সময়সীমা শেষ হয়ে থাকতে পারে — নিচের তালিকা দেখে আবার শুরু করুন।',
        lang,
      ));
    } finally {
      // Always, even after a failure: the window is meant to be shut.
      await disarmReset().catch(() => {});
      setBusy(false);
    }
  }

  const ready = backedUp !== '' && confirms(typed, schoolName) && going > 0;

  return (
    <div className="wrap">
      <div className="card">
        <h1>{bi('Start a new school', 'নতুন বিদ্যালয় শুরু করুন', lang)}</h1>
        <h2>
          {bi('Empties this school so another can be set up in it', 'এই বিদ্যালয়ের তথ্য খালি করে নতুন বিদ্যালয় সেটআপের জন্য প্রস্তুত করে', lang)}
          {' · '}<Link to="/setup">{bi('back to setup', 'সেটআপে ফিরুন', lang)}</Link>
        </h2>

        {left.length > 0 && (
          <p className="callout bad">
            <strong>{bi('Not finished.', 'সম্পন্ন হয়নি।', lang)}</strong> {leftoverList(left)}{' '}
            {bi(
              `${left.length === 1 ? 'is' : 'are'} still there. Nothing is wrong with what WAS cleared — but the rest was refused, most likely because the ${ARMED_FOR_MINUTES}-minute window ran out. Press the button again: the backup you took still covers everything, and clearing what is already empty costs nothing.`,
              `এখনো রয়ে গেছে। যেগুলো মুছে ফেলা হয়েছে সেগুলোতে কোনো সমস্যা নেই — বাকি অংশ সম্ভবত ${fmtNum(ARMED_FOR_MINUTES, lang)} মিনিটের সময়সীমা শেষ হওয়ায় আটকে গেছে। আবার বোতামে চাপ দিন: আপনার নেওয়া ব্যাকআপে সবকিছুই আছে, আর খালি কালেকশন পুনরায় পরীক্ষা করতে কোনো খরচ নেই।`,
              lang,
            )}
          </p>
        )}

        {finished ? (
          <p className="callout">
            <strong>{bi('Done.', 'সম্পন্ন।', lang)}</strong>{' '}
            {bi(
              `${done.length} collection${done.length === 1 ? '' : 's'} cleared, and every one of them counted again and found empty. Your sign-in, the school’s name and the Gemini key are untouched, so you can set the school up again from Setup. The backup you downloaded is the only copy of what was here.`,
              `${fmtNum(done.length, lang)}টি কালেকশন খালি করা হয়েছে এবং সবগুলো পুনরায় যাচাই করে ফাঁকা পাওয়া গেছে। আপনার সাইন-ইন, বিদ্যালয়ের নাম ও জেমিনি কী অক্ষত রয়েছে, তাই আপনি সেটআপ পাতা থেকে আবার শুরু করতে পারবেন। আপনার ডাউনলোড করা ব্যাকআপ ফাইলটিই আগের তথ্যের একমাত্র কপি।`,
              lang,
            )}
          </p>
        ) : (
          <>
            <label htmlFor="mode">{bi('How much', 'কতটুকু মুছবেন', lang)}</label>
            <select id="mode" value={mode} disabled={busy}
                    onChange={(e) => { setMode(e.target.value as ResetMode); setTyped(''); }}>
              <option value="records">
                {bi(
                  'The records — students, marks, attendance, money. Keeps classes, subjects and fees',
                  'শুধু রেকর্ডসমূহ — শিক্ষার্থী, নম্বর, উপস্থিতি, টাকার হিসাব। শ্রেণি, বিষয় ও ফি কাঠামো অক্ষত থাকবে',
                  lang,
                )}
              </option>
              <option value="all">
                {bi(
                  'Everything — a blank school, set up again from nothing',
                  'সবকিছু — একদম খালি বিদ্যালয়, শূন্য থেকে পুনরায় সেটআপ করার জন্য',
                  lang,
                )}
              </option>
            </select>

            <div style={{ overflowX: 'auto', marginTop: 14 }}>
              <table className="sheet">
                <thead>
                  <tr>
                    <th style={{ textAlign: 'left' }}>{bi('Collection', 'কালেকশন', lang)}</th>
                    <th>{bi('Documents', 'ডকুমেন্ট', lang)}</th>
                    <th style={{ textAlign: 'left' }}>&nbsp;</th>
                  </tr>
                </thead>
                <tbody>
                  {[...plan.clear, ...plan.keep].sort().map((name) => {
                    const clearing = plan.clear.includes(name);
                    return (
                      <tr key={name} style={clearing ? { background: 'var(--bad-soft)' } : undefined}>
                        <td style={{ textAlign: 'left' }}>{name}</td>
                        <td>{counts?.[name] !== undefined ? fmtNum(counts[name], lang) : '…'}</td>
                        <td style={{ textAlign: 'left', fontSize: 13, color: clearing ? 'var(--bad)' : 'var(--muted)' }}>
                          {clearing ? bi('cleared', 'মুছে ফেলা হবে', lang) : bi('kept', 'অক্ষত থাকবে', lang)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <p style={{ marginTop: 12 }}>
              <strong>
                {bi(
                  `${going} document${going === 1 ? '' : 's'} would be deleted`,
                  `${fmtNum(going, lang)}টি ডকুমেন্ট মুছে ফেলা হবে`,
                  lang,
                )}
              </strong>{' '}
              {bi(
                `and ${staying} kept. This cannot be undone except from the backup.`,
                `এবং ${fmtNum(staying, lang)}টি অক্ষত থাকবে। ব্যাকআপ ছাড়া এটি আর ফেরানো যাবে না।`,
                lang,
              )}
              {plan.clear.includes('counters') && bi(
                ' Student, staff and receipt numbering starts again at 1.',
                ' শিক্ষার্থী, স্টাফ ও রসিদের নম্বর ১ থেকে আবার শুরু হবে।',
                lang,
              )}
            </p>

            <h2 style={{ marginTop: 20 }}>{bi('1 · Take the backup', '১ · ব্যাকআপ নিন', lang)}</h2>
            <p style={{ color: 'var(--muted)', fontSize: 13, marginTop: 0 }}>
              {lang === 'bn' ? (
                <>যা অক্ষত থাকবে তা-সহ সম্পূর্ণ বিদ্যালয়ের তথ্য এই কম্পিউটারে ফাইল হিসেবে সংরক্ষণ করুন। <code>reset-school.mjs</code> স্ক্রিপ্ট এই একই ফরম্যাট থেকে রিস্টোর করে। এটি সম্পন্ন না হওয়া পর্যন্ত কিছুই মুছে ফেলা যাবে না।</>
              ) : (
                <>The whole school, including what is being kept, as a file on this computer.
                  It is the same format the <code>reset-school.mjs</code> script restores from.
                  Nothing can be deleted until this is done.</>
              )}
            </p>
            <button onClick={download} disabled={busy}>
              {busy && !backedUp
                ? bi('Reading…', 'পড়া হচ্ছে…', lang)
                : bi('Download the backup', 'ব্যাকআপ ডাউনলোড করুন', lang)}
            </button>
            {backedUp && (
              <div style={{ marginTop: 10, color: 'var(--accent)' }}>
                {bi('Saved', 'সংরক্ষিত হয়েছে:', lang)} {backedUp}
              </div>
            )}

            <h2 style={{ marginTop: 20 }}>{bi('2 · Type the school’s name', '২ · বিদ্যালয়ের নাম লিখুন', lang)}</h2>
            <p style={{ color: 'var(--muted)', fontSize: 13, marginTop: 0 }}>
              {schoolName ? (
                <>{bi('Exactly:', 'ঠিক এইভাবে লিখুন:', lang)} <strong>{schoolName}</strong></>
              ) : (
                bi('This school has no name set, so it cannot be emptied from here.', 'বিদ্যালয়ের নাম নির্ধারিত নেই, তাই এখান থেকে খালি করা যাবে না।', lang)
              )}
            </p>
            <input value={typed} disabled={busy || !backedUp}
                   placeholder={schoolName}
                   onChange={(e) => setTyped(e.target.value)} />

            <h2 style={{ marginTop: 20 }}>{bi('3 · Empty it', '৩ · তথ্য মুছে ফেলুন', lang)}</h2>
            <p style={{ color: 'var(--muted)', fontSize: 13, marginTop: 0 }}>
              {bi(
                `Deleting is otherwise impossible in this database. Pressing this opens a ${ARMED_FOR_MINUTES}-minute window in which an administrator may delete, and shuts it again as soon as the work is finished.`,
                `অন্য সময়ে এই ডাটাবেস থেকে তথ্য মোছা নিষিদ্ধ থাকে। এই বোতামে চাপ দিলে কেবল ${fmtNum(ARMED_FOR_MINUTES, lang)} মিনিটের জন্য অ্যাডমিনের মোছার অনুমতি চালু হবে এবং কাজ শেষ হওয়া মাত্রই তা বন্ধ হয়ে যাবে।`,
                lang,
              )}
            </p>
            <button onClick={wipe} disabled={busy || !ready}>
              {busy && backedUp
                ? bi('Emptying…', 'মুছে ফেলা হচ্ছে…', lang)
                : bi(`Empty ${schoolName || 'this school'}`, `${schoolName || 'এই বিদ্যালয়'} খালি করুন`, lang)}
            </button>
            {!ready && !busy && (
              <p style={{ color: 'var(--muted)', fontSize: 13 }}>
                {backedUp === ''
                  ? bi('Take the backup first.', 'আগে ব্যাকআপ ডাউনলোড করুন।', lang)
                  : going === 0
                    ? bi('There is nothing to delete.', 'মোছার মতো কোনো তথ্য নেই।', lang)
                    : bi('Type the school’s name exactly to enable this.', 'বোতামটি চালু করতে বিদ্যালয়ের নামটি হুবহু লিখুন।', lang)}
              </p>
            )}
          </>
        )}

        {done.length > 0 && (
          <ul style={{ fontSize: 13, color: 'var(--muted)', marginTop: 12 }}>
            {done.map((d) => <li key={d}>{d}</li>)}
          </ul>
        )}
        {problem && <div className="err">{problem}</div>}
      </div>
    </div>
  );
}
