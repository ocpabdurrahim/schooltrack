import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  type Notice,
  deleteNotice,
  listNotices,
  saveNotice,
} from '../data/publicsite';
import { bi, fmtNum, tr, useLang } from '../i18n';

/**
 * Notices only. The rest of what the public page shows -- the school card,
 * figures, committee, staff, photographs, events, exams -- is decided on
 * the public-page screen (Noticeboard.tsx); this screen exists so putting a
 * notice up does not mean scrolling past all of that.
 *
 * ADMIN only, matching the rules: every notice here is world-readable.
 */

const blankNotice = (): Notice => ({
  noticeId: '', title: '', body: '', titleBn: '', bodyBn: '',
  date: new Date().toISOString().slice(0, 10), pinned: false,
});

export default function Notices() {
  const lang = useLang();
  const [notices, setNotices] = useState<Notice[]>([]);
  const [notice, setNotice] = useState<Notice>(blankNotice());
  const [busy, setBusy] = useState(true);
  const [problem, setProblem] = useState('');
  const [said, setSaid] = useState('');

  async function reload() {
    setNotices(await listNotices());
  }

  useEffect(() => {
    (async () => {
      try {
        await reload();
      } catch {
        setProblem(bi('Could not read the notices.', 'নোটিশগুলো পড়া যায়নি।', lang));
      } finally {
        setBusy(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function run(what: string, job: () => Promise<string | void>) {
    setBusy(true); setProblem(''); setSaid('');
    try {
      const note = await job();
      await reload();
      setSaid(note || bi(`${what} done.`, `${what} সম্পন্ন হয়েছে।`, lang));
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      setProblem(
        msg
          ? bi(`${what} failed: ${msg}`, `${what} ব্যর্থ হয়েছে: ${msg}`, lang)
          : bi(
              `${what} was refused. Only an administrator may change notices.`,
              `${what}-এর অনুমতি দেওয়া হয়নি। শুধু অ্যাডমিন নোটিশ বদলাতে পারেন।`,
              lang,
            ),
      );
    } finally {
      setBusy(false);
    }
  }

  const muted = { color: 'var(--muted)' } as const;
  const field = { width: '100%', marginBottom: 8 } as const;
  const row = { borderTop: '1px solid var(--line)', paddingTop: 10, marginTop: 10 } as const;

  return (
    <>
      <h1>{bi('Manage notices', 'নোটিশ পরিচালনা', lang)}</h1>
      <p style={muted}>
        {bi(
          'Notices appear on the public page, newest first, with pinned ones kept at the top. Anyone can read them, with no sign-in.',
          'নোটিশ পাবলিক পেজে দেখায়, নতুনগুলো আগে, উপরে রাখাগুলো সবার উপরে। সাইন-ইন ছাড়াই যে কেউ পড়তে পারে।',
          lang,
        )}{' '}
        <Link to="/p">{bi('See it as the public sees it', 'জনসাধারণ যেভাবে দেখে সেভাবে দেখুন', lang)}</Link>
      </p>
      {problem ? <div className="err">{problem}</div> : null}
      {said ? <div className="good">{said}</div> : null}

      <div className="card">
        <h2>{notice.noticeId
          ? bi('Edit the notice', 'নোটিশ সম্পাদনা করুন', lang)
          : bi('New notice', 'নতুন নোটিশ', lang)}</h2>
        <label>{bi('Title', 'শিরোনাম', lang)}<input style={field} value={notice.title}
          onChange={(e) => setNotice({ ...notice, title: e.target.value })} /></label>
        <label>{bi('Dated', 'তারিখ', lang)}<input style={field} type="date" value={notice.date}
          onChange={(e) => setNotice({ ...notice, date: e.target.value })} /></label>
        <label>{bi('Notice', 'নোটিশ', lang)}<textarea style={{ ...field, minHeight: 90 }} value={notice.body}
          onChange={(e) => setNotice({ ...notice, body: e.target.value })} /></label>
        <label>{bi('Title in Bangla (optional)', 'বাংলায় শিরোনাম (ঐচ্ছিক)', lang)}<input style={field} value={notice.titleBn ?? ''}
          onChange={(e) => setNotice({ ...notice, titleBn: e.target.value })} /></label>
        <label>{bi('Notice in Bangla (optional)', 'বাংলায় নোটিশ (ঐচ্ছিক)', lang)}<textarea style={{ ...field, minHeight: 90 }} value={notice.bodyBn ?? ''}
          onChange={(e) => setNotice({ ...notice, bodyBn: e.target.value })} /></label>
        <p style={{ ...muted, fontSize: 13, marginTop: 0 }}>
          {bi('The Bangla version shows when the public page is in Bangla. Leave blank to show the text above in both languages.', 'পাবলিক পেজ বাংলায় থাকলে বাংলা সংস্করণটি দেখাবে। খালি রাখলে উপরের লেখাই দুই ভাষায় দেখাবে।', lang)}
        </p>
        <label style={{ display: 'block', marginBottom: 8 }}>
          <input type="checkbox" checked={notice.pinned}
                 onChange={(e) => setNotice({ ...notice, pinned: e.target.checked })} />
          {' '}{bi('Keep at the top', 'সবার উপরে রাখুন', lang)}
        </label>
        <button disabled={busy || !notice.title.trim()}
                onClick={() => run(bi('Saving the notice', 'নোটিশ সংরক্ষণ', lang), async () => {
                  await saveNotice(notice);
                  setNotice(blankNotice());
                  return bi('The notice is up.', 'নোটিশটি প্রকাশ করা হয়েছে।', lang);
                })}>
          {notice.noticeId ? bi('Save the changes', 'পরিবর্তন সংরক্ষণ করুন', lang) : bi('Put this notice up', 'এই নোটিশটি প্রকাশ করুন', lang)}
        </button>
        {notice.noticeId ? (
          <button style={{ marginLeft: 8 }} onClick={() => setNotice(blankNotice())}>
            {bi('New notice instead', 'বরং নতুন নোটিশ', lang)}
          </button>
        ) : null}
      </div>

      <div className="card">
        <h2>{bi('Notices', 'নোটিশসমূহ', lang)}</h2>
        {notices.length === 0 ? (
          <p style={muted}>{bi('No notices are up.', 'কোনো নোটিশ প্রকাশ করা নেই।', lang)}</p>
        ) : notices.map((n) => (
          <div key={n.noticeId} style={row}>
            <strong>{lang === 'bn' && n.titleBn ? n.titleBn : n.title}</strong>
            {n.pinned ? <span style={muted}>{bi(' · pinned', ' · উপরে রাখা', lang)}</span> : null}
            <div style={{ ...muted, fontSize: 13 }}>{fmtNum(n.date, lang)}</div>
            <button style={{ marginTop: 6 }} onClick={() => setNotice({ ...blankNotice(), ...n })}>{tr('Edit', lang)}</button>
            <button style={{ marginTop: 6, marginLeft: 8 }} disabled={busy}
                    onClick={() => {
                      if (!window.confirm(bi(`Take down "${n.title}"?`, `"${n.title}" সরিয়ে ফেলবেন?`, lang))) return;
                      run(bi('Taking the notice down', 'নোটিশ সরিয়ে ফেলা', lang), () => deleteNotice(n.noticeId));
                    }}>
              {bi('Take down', 'সরিয়ে ফেলুন', lang)}
            </button>
          </div>
        ))}
      </div>
    </>
  );
}
