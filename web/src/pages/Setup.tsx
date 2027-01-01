import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  type ClassRow,
  DEFAULT_SETTINGS,
  type SchoolSettings,
  getSettings,
  listAllClasses,
  saveSettings,
} from '../data/admin';
import { resetAttendance } from '../data/attendance';
import { getIntegrations, maskKey, saveIntegrations } from '../data/integrations';
import { listModels, rankVisionModels } from '../data/gemini';
import { BUILD, isStale, liveBuild } from '../data/freshness';
import { bi, fmtNum, tr, trClassName, trDay, useLang } from '../i18n';

const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

export default function Setup() {
  const lang = useLang();
  const [s, setS] = useState<SchoolSettings>(DEFAULT_SETTINGS);
  const [busy, setBusy] = useState(true);
  const [saved, setSaved] = useState('');
  const [problem, setProblem] = useState('');

  // Attendance reset (clear demo marks or start a clean year).
  const [allClasses, setAllClasses] = useState<ClassRow[]>([]);
  const [resetClassId, setResetClassId] = useState('');
  const [resetFrom, setResetFrom] = useState('');
  const [resetTo, setResetTo] = useState('');
  const [confirmResetAtt, setConfirmResetAtt] = useState(false);
  const [resetAttBusy, setResetAttBusy] = useState(false);
  const [resetAttMsg, setResetAttMsg] = useState('');
  const [resetAttErr, setResetAttErr] = useState('');

  // The Gemini key, for reading photographed mark sheets. Kept apart from the
  // settings above because it is kept apart in the database too: settings are
  // readable by parents, and an API key must not be.
  const [keyOnFile, setKeyOnFile] = useState('');
  const [newKey, setNewKey] = useState('');
  const [model, setModel] = useState('');
  const [keyNote, setKeyNote] = useState('');
  const [keyProblem, setKeyProblem] = useState('');
  const [keyBusy, setKeyBusy] = useState(false);

  // Which build this page is running, and whether it is the one deployed.
  // Readable aloud down a telephone, which is the whole point of it.
  const [live, setLive] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    liveBuild().then((b) => { setLive(b); setChecked(true); });
  }, []);

  useEffect(() => {
    getSettings()
      .then((got) => { if (got) setS({ ...DEFAULT_SETTINGS, ...got }); })
      .catch(() => setProblem(bi('Could not read the settings.', 'সেটিংস পড়া যায়নি।', lang)))
      .finally(() => setBusy(false));
    listAllClasses().then(setAllClasses).catch(() => {});
    getIntegrations().then((i) => {
      setKeyOnFile(i.geminiApiKey);
      setModel(i.geminiModel);
    });
  }, []);

  /**
   * Saves the key and immediately spends it on one cheap call, so the person
   * who pasted it finds out NOW whether it works -- rather than a teacher
   * finding out over a pile of scripts.
   */
  async function saveKey() {
    const key = newKey.trim();
    if (!key) return;
    setKeyBusy(true); setKeyNote(''); setKeyProblem('');
    try {
      const ranked = rankVisionModels(await listModels(key));
      if (!ranked.length) {
        throw new Error(bi(
          'That key works, but has no model on it that can read a picture.',
          'এই কী-টি কাজ করছে, কিন্তু এতে ছবি পড়ার উপযোগী কোনো মডেল নেই।',
          lang,
        ));
      }
      const picked = ranked[0];
      await saveIntegrations({ geminiApiKey: key, geminiModel: picked, geminiModels: ranked });
      setKeyOnFile(key);
      setModel(picked);
      setNewKey('');
      // The runners-up matter to say out loud: the best model is also the
      // busiest, and knowing there is somewhere to fall back to is the
      // difference between "come back later" and "it sorted itself out".
      const spare = ranked.length - 1;
      setKeyNote(bi(
        `Saved, and checked against Google. Sheets will be read by ${picked}`
        + (spare > 0
          ? `, falling back to ${ranked.slice(1).join(', ')} if it is busy.`
          : '. It is the only model on this key that can read a picture.'),
        `সংরক্ষিত এবং গুগলের সাথে যাচাইকৃত। নম্বরপত্র পড়বে ${picked}`
        + (spare > 0
          ? `, ব্যস্ত থাকলে বিকল্প হিসেবে ${ranked.slice(1).join(', ')} ব্যবহার হবে।`
          : '। এই কী-তে ছবি পড়ার এটিই একমাত্র মডেল।'),
        lang,
      ));
    } catch (err) {
      setKeyProblem(err instanceof Error ? err.message : bi('That key could not be checked.', 'কী-টি যাচাই করা যায়নি।', lang));
    }
    setKeyBusy(false);
  }

  async function forgetKey() {
    setKeyBusy(true); setKeyNote(''); setKeyProblem('');
    try {
      await saveIntegrations({ geminiApiKey: '', geminiModel: '' });
      setKeyOnFile(''); setModel(''); setNewKey('');
      setKeyNote(bi('Removed. Mark sheets can no longer be scanned.', 'মুছে ফেলা হয়েছে। এখন আর নম্বরপত্র স্ক্যান করা যাবে না।', lang));
    } catch {
      setKeyProblem(bi('That was refused. Only an administrator may change this.', 'অনুমতি মেলেনি। কেবল অ্যাডমিন এটি পরিবর্তন করতে পারেন।', lang));
    }
    setKeyBusy(false);
  }

  const field = (k: keyof SchoolSettings) => ({
    value: (s[k] as string) ?? '',
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setS({ ...s, [k]: e.target.value }),
  });

  const toggleDay = (d: string) =>
    setS({
      ...s,
      weekendDays: s.weekendDays.includes(d)
        ? s.weekendDays.filter((x) => x !== d)
        : [...s.weekendDays, d],
    });

  async function save() {
    setBusy(true);
    setSaved('');
    setProblem('');
    try {
      await saveSettings(s);
      setSaved(bi('Saved.', 'সংরক্ষিত হয়েছে।', lang));
    } catch {
      setProblem(bi(
        'That save was refused. Only an administrator may change the settings.',
        'সংরক্ষণ সম্ভব হয়নি। কেবল অ্যাডমিন সেটিংস পরিবর্তন করতে পারেন।',
        lang,
      ));
    }
    setBusy(false);
  }

  const classLabel = (c: ClassRow) => {
    if (lang === 'en') return c.displayName;
    const base = trClassName(c.className, 'bn');
    return c.section ? `${base} - ${c.section}` : base;
  };

  return (
    <div className="wrap">
      <div className="card">
        <h1>{tr('School setup', lang)}</h1>
        <h2>{bi('The name and session used on every screen, card and report', 'প্রতিটি পাতা, আইডি কার্ড ও প্রতিবেদনে ব্যবহৃত নাম ও শিক্ষাবর্ষ', lang)}</h2>

        <label htmlFor="n">{bi('School name', 'বিদ্যালয়ের নাম (ইংরেজি)', lang)}</label>
        <input id="n" {...field('instituteName')} />

        <label htmlFor="nbn">{bi('School name (Bangla)', 'বিদ্যালয়ের নাম (বাংলা)', lang)}</label>
        <input
          id="nbn"
          placeholder="মঠখোলা বহুমুখী উচ্চ বিদ্যালয়"
          {...field('instituteNameBn')}
        />

        <label htmlFor="sess">{tr('Session', lang)}</label>
        <input id="sess" placeholder={fmtNum('2026', lang)} {...field('sessionLabel')} />

        <label htmlFor="addr">{bi('Address', 'ঠিকানা (ইংরেজি)', lang)}</label>
        <input id="addr" {...field('address')} />

        <label htmlFor="addrbn">{bi('Address (Bangla)', 'ঠিকানা (বাংলা)', lang)}</label>
        <input
          id="addrbn"
          placeholder="মঠখোলা, পাকুন্দিয়া, কিশোরগঞ্জ"
          {...field('addressBn')}
        />

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 200px' }}>
            <label htmlFor="eiin">EIIN</label>
            <input id="eiin" {...field('eiin')} />
          </div>
          <div style={{ flex: '2 1 240px' }}>
            <label htmlFor="head">{bi('Head teacher', 'প্রধান শিক্ষক', lang)}</label>
            <input id="head" {...field('headTeacher')} />
          </div>
        </div>

        <label>{bi('Weekend days', 'সাপ্তাহিক ছুটির দিন', lang)}</label>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {DAYS.map((d) => (
            <label key={d} style={{ display: 'flex', gap: 6, alignItems: 'center', margin: 0 }}>
              <input
                type="checkbox"
                style={{ width: 'auto' }}
                checked={s.weekendDays.includes(d)}
                onChange={() => toggleDay(d)}
              />
              {trDay(d, lang)}
            </label>
          ))}
        </div>

        <hr style={{ margin: '16px 0', border: 'none', borderTop: '1px solid var(--border, #e2e8f0)' }} />

        <h3 style={{ margin: '0 0 6px' }}>{bi('Government female tuition scholarship', 'সরকারি ছাত্রী উপবৃত্তি / বেতন মওকুফ', lang)}</h3>
        <p className="muted small" style={{ marginTop: 0 }}>
          {lang === 'bn' ? (
            <>ফি আদায়, বকেয়া, শিক্ষার্থী প্রতিবেদন ও খাতভিত্তিক প্রতিবেদনে সব ছাত্রীর জন্য স্বয়ংক্রিয়ভাবে <strong>বৃত্তিপ্রাপ্ত</strong> (১০০% মাসিক বেতন মওকুফ) প্রযোজ্য হবে; পরীক্ষার ফি, সেশন ফি, ল্যাব বা জরিমানা অপরিবর্তিত থাকবে।</>
          ) : (
            <>Automatically applies <strong>Scholarship</strong> (100% monthly tuition waiver)
              to every female student across Collect Fee, Dues, Fee Statements, and Reports,
              while keeping Exam, Session, Lab, and Fine fees intact.</>
          )}
        </p>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '8px 0' }}>
          <input
            type="checkbox"
            style={{ width: 'auto' }}
            checked={!!s.femaleScholarshipEnabled}
            onChange={(e) => {
              const on = e.target.checked;
              const defYear = /^\d{4}$/.test((s.sessionLabel ?? '').trim())
                ? (s.sessionLabel ?? '').trim()
                : '';
              setS({
                ...s,
                femaleScholarshipEnabled: on,
                femaleScholarshipFrom: on && !s.femaleScholarshipFrom ? defYear : s.femaleScholarshipFrom,
              });
            }}
          />
          {bi('Waive monthly tuition fee for all female students', 'সকল ছাত্রীর মাসিক বেতন (টিউশন ফি) মওকুফ করুন', lang)}
        </label>
        {s.femaleScholarshipEnabled && (
          <div>
            <label htmlFor="fsch-from">
              {bi(
                'Apply from session (optional, e.g. 2027 — leave blank for all sessions)',
                'কোন শিক্ষাবর্ষ থেকে প্রযোজ্য (ঐচ্ছিক, যেমন ২০২৭ — সব শিক্ষাবর্ষের জন্য খালি রাখুন)',
                lang,
              )}
            </label>
            <input
              id="fsch-from"
              placeholder={fmtNum('2027', lang)}
              value={s.femaleScholarshipFrom ?? ''}
              onChange={(e) => setS({ ...s, femaleScholarshipFrom: e.target.value })}
            />
          </div>
        )}

        <button onClick={save} disabled={busy}>
          {busy ? tr('Saving…', lang) : bi('Save settings', 'সেটিংস সংরক্ষণ করুন', lang)}
        </button>
        {saved && <span style={{ marginLeft: 12, color: 'var(--accent)' }}>{saved}</span>}
        {problem && <div className="err">{problem}</div>}
      </div>

      <div className="card">
        <h2>{bi('Attendance year & reset', 'উপস্থিতির বছর ও রিসেট', lang)}</h2>
        <p className="muted small">
          {bi(
            'When auto-reset is on, attendance summaries start fresh every 1 January (and on 1 January of the active session if a future session is selected early, e.g. Session 2027 starting 2027-01-01). Set an optional start date if classes open later than 1 January.',
            'স্বয়ংক্রিয় রিসেট চালু থাকলে প্রতি ১ জানুয়ারি থেকে উপস্থিতির হিসাব নতুন করে শুরু হয় (ভবিষ্যৎ শিক্ষাবর্ষ আগেভাগে নির্বাচন করা হলে ওই শিক্ষাবর্ষের ১ জানুয়ারি থেকে)। ১ জানুয়ারির পরে ক্লাস শুরু হলে নিচে শুরুর তারিখ দিন।',
            lang,
          )}
        </p>

        <label style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '10px 0' }}>
          <input
            type="checkbox"
            style={{ width: 'auto' }}
            checked={s.attendanceAutoResetJan1 !== false}
            onChange={(e) => setS({ ...s, attendanceAutoResetJan1: e.target.checked })}
          />
          {bi('Auto-reset attendance summaries every 1 January', 'প্রতি ১ জানুয়ারি উপস্থিতির সারসংক্ষেপ স্বয়ংক্রিয়ভাবে রিসেট করুন', lang)}
        </label>

        <label htmlFor="att-start">{bi('Attendance start date (optional, YYYY-MM-DD)', 'উপস্থিতি শুরুর তারিখ (ঐচ্ছিক, YYYY-MM-DD)', lang)}</label>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <input
            id="att-start"
            type="date"
            style={{ flex: '1 1 180px' }}
            value={s.attendanceStartDate ?? ''}
            onChange={(e) => setS({ ...s, attendanceStartDate: e.target.value })}
          />
          {s.attendanceStartDate && (
            <button
              type="button"
              className="ghost"
              onClick={() => setS({ ...s, attendanceStartDate: '' })}
            >
              {bi('Clear date', 'তারিখ মুছুন', lang)}
            </button>
          )}
        </div>

        <button onClick={save} disabled={busy} style={{ marginTop: 10 }}>
          {busy ? tr('Saving…', lang) : bi('Save settings', 'সেটিংস সংরক্ষণ করুন', lang)}
        </button>

        <hr style={{ margin: '18px 0', border: 'none', borderTop: '1px solid var(--border, #e2e8f0)' }} />

        <h3 style={{ margin: '0 0 6px' }}>{bi('Reset recorded attendance (demo / year start)', 'সংরক্ষিত উপস্থিতি মুছুন (ডেমো / বছরের শুরু)', lang)}</h3>
        <p className="muted small" style={{ marginTop: 0 }}>
          {bi(
            'Deletes recorded attendance marks and day registers in the chosen range so students no longer show as absent from earlier demo or trial entries. Leave dates empty to delete all recorded marks for the chosen scope.',
            'নির্ধারিত পরিসরের সংরক্ষিত উপস্থিতি ও দৈনিক হাজিরা মুছে ফেলে, যাতে আগের পরীক্ষামূলক বা ডেমো এন্ট্রির কারণে শিক্ষার্থীরা অনুপস্থিত না দেখায়। নির্বাচিত শাখার সব উপস্থিতি মুছতে তারিখ খালি রাখুন।',
            lang,
          )}
        </p>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 180px' }}>
            <label htmlFor="rst-cls">{tr('Section', lang)}</label>
            <select
              id="rst-cls"
              value={resetClassId}
              onChange={(e) => { setResetClassId(e.target.value); setConfirmResetAtt(false); }}
            >
              <option value="">{bi('All sections', 'সকল শাখা', lang)}</option>
              {allClasses.map((c) => (
                <option key={c.classId} value={c.classId}>{classLabel(c)}</option>
              ))}
            </select>
          </div>
          <div style={{ flex: '1 1 150px' }}>
            <label htmlFor="rst-from">{bi('From date (optional)', 'শুরুর তারিখ (ঐচ্ছিক)', lang)}</label>
            <input
              id="rst-from"
              type="date"
              value={resetFrom}
              onChange={(e) => { setResetFrom(e.target.value); setConfirmResetAtt(false); }}
            />
          </div>
          <div style={{ flex: '1 1 150px' }}>
            <label htmlFor="rst-to">{bi('To date (optional)', 'শেষ তারিখ (ঐচ্ছিক)', lang)}</label>
            <input
              id="rst-to"
              type="date"
              value={resetTo}
              onChange={(e) => { setResetTo(e.target.value); setConfirmResetAtt(false); }}
            />
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="ghost"
            disabled={resetAttBusy}
            onClick={async () => {
              if (!confirmResetAtt) {
                setConfirmResetAtt(true);
                setResetAttMsg('');
                setResetAttErr('');
                return;
              }
              setResetAttBusy(true);
              setResetAttMsg('');
              setResetAttErr('');
              try {
                const { deletedMarks, deletedSessions } = await resetAttendance({
                  classId: resetClassId || undefined,
                  fromDate: resetFrom || undefined,
                  toDate: resetTo || undefined,
                });
                setConfirmResetAtt(false);
                setResetAttMsg(
                  deletedMarks > 0 || deletedSessions > 0
                    ? bi(
                      `Cleared ${deletedMarks} mark(s) and ${deletedSessions} day register(s).`,
                      `${fmtNum(deletedMarks, lang)}টি উপস্থিতি এবং ${fmtNum(deletedSessions, lang)}টি দৈনিক হাজিরা মুছে ফেলা হয়েছে।`,
                      lang,
                    )
                    : bi('No matching attendance marks were found.', 'কোনো মিল থাকা উপস্থিতির তথ্য পাওয়া যায়নি।', lang),
                );
              } catch {
                setResetAttErr(bi(
                  'Could not reset attendance. Only an administrator can delete marks.',
                  'উপস্থিতি রিসেট করা যায়নি। কেবল অ্যাডমিন হাজিরার তথ্য মুছতে পারেন।',
                  lang,
                ));
              } finally {
                setResetAttBusy(false);
              }
            }}
          >
            {resetAttBusy
              ? bi('Resetting…', 'রিসেট হচ্ছে…', lang)
              : confirmResetAtt
                ? bi('Confirm reset — delete matching marks', 'নিশ্চিত করুন — মিল থাকা উপস্থিতি মুছে ফেলুন', lang)
                : bi('Reset attendance', 'উপস্থিতি রিসেট করুন', lang)}
          </button>
          {confirmResetAtt && !resetAttBusy && (
            <button type="button" className="ghost" onClick={() => setConfirmResetAtt(false)}>
              {tr('Cancel', lang)}
            </button>
          )}
        </div>
        {resetAttMsg && <p style={{ color: 'var(--accent)', marginTop: 8 }}>{resetAttMsg}</p>}
        {resetAttErr && <div className="err" style={{ marginTop: 8 }}>{resetAttErr}</div>}
      </div>

      <div className="card">
        <h2>{bi('Reading mark sheets', 'নম্বরপত্র স্ক্যান (জেমিনি)', lang)}</h2>
        <p className="muted small">
          {lang === 'bn' ? (
            <>একটি Gemini কী ব্যবহার করলে অ্যাপটি নম্বরপত্রের ছবি পড়ে নম্বর এন্ট্রি করতে পারে। এটি না থাকলে আগের মতোই হাতে নম্বর টাইপ করা যাবে, আর কোনো পরিবর্তন হবে না। কী তৈরি করুন:{' '}
              <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">
                aistudio.google.com/apikey
              </a>।</>
          ) : (
            <>A Gemini key lets the app read a photographed mark sheet. Without one,
              marks are typed in as before and nothing else changes. Make a key at{' '}
              <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">
                aistudio.google.com/apikey
              </a>.</>
          )}
        </p>
        <p className="muted small">
          {bi(
            "The key is stored in this school's own database, where only an administrator or a teacher can reach it — never in the app's code, which is public. A photographed sheet is sent to Google to be read.",
            'এই কী-টি বিদ্যালয়ের নিজস্ব ডাটাবেসে সংরক্ষিত থাকে, যা কেবল অ্যাডমিন ও শিক্ষকরা ব্যবহার করতে পারেন — অ্যাপের পাবলিক কোডে নয়। নম্বরপত্রের ছবি পড়ার জন্য গুগলের সার্ভারে পাঠানো হয়।',
            lang,
          )}
        </p>

        {keyOnFile ? (
          <p>
            {bi('Key on file:', 'সংরক্ষিত কী:', lang)} <code>{maskKey(keyOnFile)}</code>
            {model && <> · {bi('sheets are read by', 'ব্যবহৃত মডেল:', lang)} <code>{model}</code></>}
          </p>
        ) : (
          <p className="muted">{bi('No key yet. Mark sheets cannot be scanned.', 'এখনো কোনো কী নেই। নম্বরপত্র স্ক্যান করা যাবে না।', lang)}</p>
        )}

        <label htmlFor="gkey">{keyOnFile ? bi('Replace the key', 'কী পরিবর্তন করুন', lang) : bi('Paste the key', 'কী পেস্ট করুন', lang)}</label>
        <input
          id="gkey"
          type="password"
          autoComplete="off"
          spellCheck={false}
          placeholder="AIza…"
          value={newKey}
          onChange={(e) => setNewKey(e.target.value)}
        />

        <div className="btn-row" style={{ marginTop: 10 }}>
          <button onClick={saveKey} disabled={keyBusy || newKey.trim() === ''}>
            {keyBusy ? bi('Checking…', 'যাচাই হচ্ছে…', lang) : bi('Save and check the key', 'সংরক্ষণ ও যাচাই করুন', lang)}
          </button>
          {keyOnFile && (
            <button className="ghost" onClick={forgetKey} disabled={keyBusy}>
              {bi('Remove the key', 'কী মুছে ফেলুন', lang)}
            </button>
          )}
        </div>

        {keyNote && <div style={{ marginTop: 10, color: 'var(--accent)' }}>{keyNote}</div>}
        {keyProblem && <div className="err">{keyProblem}</div>}
      </div>

      <div className="card">
        <h1>{bi('Start a new session', 'নতুন শিক্ষাবর্ষ শুরু করুন', lang)}</h1>
        <h2>{bi('Roll over to next academic year without wiping past records', 'পুরোনো তথ্য অক্ষুণ্ণ রেখে পরবর্তী শিক্ষাবর্ষে উত্তীর্ণ হোন', lang)}</h2>
        <p style={{ color: 'var(--muted)', fontSize: 14, marginTop: 0 }}>
          {bi(
            'Keeps every past fee ledger, receipt, attendance log, exam mark, and tabulation sheet intact, while copying fee rates, creating next year’s exams, and moving active classes up top-down.',
            'আগের সব ফি খাতা, রসিদ, উপস্থিতির হিসাব, পরীক্ষার নম্বর ও ট্যাবুলেশন শিট অক্ষত রেখে ফি হার কপি, নতুন বছরের পরীক্ষা তৈরি এবং সক্রিয় শ্রেণিগুলোকে ওপর থেকে নিচে পরবর্তী শ্রেণিতে উন্নীত করে।',
            lang,
          )}
        </p>
        <Link to="/setup/new-session">
          <button className="ghost">{bi('Start a new session…', 'নতুন শিক্ষাবর্ষ শুরু করুন…', lang)}</button>
        </Link>
      </div>

      {/*
        Last on the page, and a link rather than a button that does it: the
        screen it opens counts what would go, insists on a backup, and makes
        the school's name be typed. Nothing here deletes anything.
      */}
      <div className="card">
        <h1>{bi('Start a new school', 'নতুন বিদ্যালয় শুরু করুন', lang)}</h1>
        <h2>{bi('Empties this school so another can be set up in it', 'এই বিদ্যালয়ের তথ্য খালি করে নতুন বিদ্যালয় সেটআপের জন্য প্রস্তুত করে', lang)}</h2>
        <p style={{ color: 'var(--muted)', fontSize: 14, marginTop: 0 }}>
          {lang === 'bn' ? (
            <>শিক্ষার্থী, নম্বর, উপস্থিতি ও টাকার হিসাব মুছে দেয় — সব কিছু অথবা শ্রেণি ও বিষয় রেখে শুধু রেকর্ডসমূহ। আপনার লগইন, বিদ্যালয়ের নাম ও জেমিনি কী অক্ষত থাকবে, যাতে আপনি লক হয়ে না যান। পরের পাতায় কী কী মুছবে তা দেখানো হবে এবং আগে ব্যাকআপ নেওয়া হবে;{' '}
              <strong>বিদ্যালয়ের নাম টাইপ না করা পর্যন্ত কিছুই মুছবে না</strong>।</>
          ) : (
            <>Clears the students, marks, attendance and money — everything, or just the
              records, keeping the classes and subjects. Your sign-in, the school&rsquo;s
              name and the Gemini key are kept either way, so you are not locked out.
              The next screen counts what would go and takes a backup first;{' '}
              <strong>nothing is deleted until you type the school&rsquo;s name</strong>.</>
          )}
        </p>
        <Link to="/setup/reset">
          <button className="ghost">{bi('Start a new school…', 'নতুন বিদ্যালয় শুরু করুন…', lang)}</button>
        </Link>
      </div>

      {/* Which version is on screen. It is here because "I cannot see the
          change you deployed" has no answer without it — the page and the
          server can now be compared instead of guessed at. */}
      <div className="card">
        <h1>{bi('This version', 'এই সংস্করণ', lang)}</h1>
        <div className="row">
          <span>{bi('Running on this screen', 'বর্তমান পাতায় চালু আছে', lang)}</span>
          <span style={{ fontFamily: 'monospace' }}>{BUILD}</span>
        </div>
        <div className="row">
          <span>{bi('Published on the server', 'সার্ভারে প্রকাশিত', lang)}</span>
          <span style={{ fontFamily: 'monospace' }}>
            {!checked ? bi('checking…', 'যাচাই হচ্ছে…', lang) : live ?? bi('could not be read', 'পড়া যায়নি', lang)}
          </span>
        </div>
        {isStale(BUILD, live) ? (
          <p style={{ marginBottom: 0 }}>
            <strong>{bi('This page is running an older version.', 'এই পাতায় পুরোনো সংস্করণ চলছে।', lang)}</strong>{' '}
            <button onClick={() => window.location.reload()}>{tr('Reload now', lang)}</button>
          </p>
        ) : checked && live !== null ? (
          <p style={{ color: 'var(--muted)', fontSize: 14, marginBottom: 0 }}>
            {bi('Up to date — this page is the version on the server.', 'হালনাগাদ — এই পাতাটি সার্ভারের সর্বশেষ সংস্করণে চলছে।', lang)}
          </p>
        ) : null}
      </div>
    </div>
  );
}
