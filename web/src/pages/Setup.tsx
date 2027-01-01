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

const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

export default function Setup() {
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
      .catch(() => setProblem('Could not read the settings.'))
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
      if (!ranked.length) throw new Error('That key works, but has no model on it that can read a picture.');
      const picked = ranked[0];
      await saveIntegrations({ geminiApiKey: key, geminiModel: picked, geminiModels: ranked });
      setKeyOnFile(key);
      setModel(picked);
      setNewKey('');
      // The runners-up matter to say out loud: the best model is also the
      // busiest, and knowing there is somewhere to fall back to is the
      // difference between "come back later" and "it sorted itself out".
      const spare = ranked.length - 1;
      setKeyNote(
        `Saved, and checked against Google. Sheets will be read by ${picked}`
        + (spare > 0
          ? `, falling back to ${ranked.slice(1).join(', ')} if it is busy.`
          : '. It is the only model on this key that can read a picture.'),
      );
    } catch (err) {
      setKeyProblem(err instanceof Error ? err.message : 'That key could not be checked.');
    }
    setKeyBusy(false);
  }

  async function forgetKey() {
    setKeyBusy(true); setKeyNote(''); setKeyProblem('');
    try {
      await saveIntegrations({ geminiApiKey: '', geminiModel: '' });
      setKeyOnFile(''); setModel(''); setNewKey('');
      setKeyNote('Removed. Mark sheets can no longer be scanned.');
    } catch {
      setKeyProblem('That was refused. Only an administrator may change this.');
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
      setSaved('Saved.');
    } catch {
      setProblem('That save was refused. Only an administrator may change the settings.');
    }
    setBusy(false);
  }

  return (
    <div className="wrap">
      <div className="card">
        <h1>School setup</h1>
        <h2>The name and session used on every screen, card and report</h2>

        <label htmlFor="n">School name</label>
        <input id="n" {...field('instituteName')} />

        <label htmlFor="nbn">School name (Bangla / বাংলা)</label>
        <input
          id="nbn"
          placeholder="মঠখোলা বহুমুখী উচ্চ বিদ্যালয়"
          {...field('instituteNameBn')}
        />

        <label htmlFor="sess">Session</label>
        <input id="sess" placeholder="2026" {...field('sessionLabel')} />

        <label htmlFor="addr">Address</label>
        <input id="addr" {...field('address')} />

        <label htmlFor="addrbn">Address (Bangla / বাংলা)</label>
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
            <label htmlFor="head">Head teacher</label>
            <input id="head" {...field('headTeacher')} />
          </div>
        </div>

        <label>Weekend days</label>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {DAYS.map((d) => (
            <label key={d} style={{ display: 'flex', gap: 6, alignItems: 'center', margin: 0 }}>
              <input
                type="checkbox"
                style={{ width: 'auto' }}
                checked={s.weekendDays.includes(d)}
                onChange={() => toggleDay(d)}
              />
              {d}
            </label>
          ))}
        </div>

        <hr style={{ margin: '16px 0', border: 'none', borderTop: '1px solid var(--border, #e2e8f0)' }} />

        <h3 style={{ margin: '0 0 6px' }}>Government female tuition scholarship</h3>
        <p className="muted small" style={{ marginTop: 0 }}>
          Automatically applies <strong>Scholarship</strong> (100% monthly tuition waiver)
          to every female student across Collect Fee, Dues, Fee Statements, and Reports,
          while keeping Exam, Session, Lab, and Fine fees intact.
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
          Waive monthly tuition fee for all female students
        </label>
        {s.femaleScholarshipEnabled && (
          <div>
            <label htmlFor="fsch-from">Apply from session (optional, e.g. 2027 — leave blank for all sessions)</label>
            <input
              id="fsch-from"
              placeholder="2027"
              value={s.femaleScholarshipFrom ?? ''}
              onChange={(e) => setS({ ...s, femaleScholarshipFrom: e.target.value })}
            />
          </div>
        )}

        <button onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save settings'}</button>
        {saved && <span style={{ marginLeft: 12, color: 'var(--accent)' }}>{saved}</span>}
        {problem && <div className="err">{problem}</div>}
      </div>

      <div className="card">
        <h2>Attendance year &amp; reset</h2>
        <p className="muted small">
          When auto-reset is on, attendance summaries start fresh every 1 January
          (and on 1 January of the active session if a future session is selected
          early, e.g. Session 2027 starting 2027-01-01). Set an optional start
          date if classes open later than 1 January.
        </p>

        <label style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '10px 0' }}>
          <input
            type="checkbox"
            style={{ width: 'auto' }}
            checked={s.attendanceAutoResetJan1 !== false}
            onChange={(e) => setS({ ...s, attendanceAutoResetJan1: e.target.checked })}
          />
          Auto-reset attendance summaries every 1 January
        </label>

        <label htmlFor="att-start">Attendance start date (optional, YYYY-MM-DD)</label>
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
              Clear date
            </button>
          )}
        </div>

        <button onClick={save} disabled={busy} style={{ marginTop: 10 }}>
          {busy ? 'Saving…' : 'Save settings'}
        </button>

        <hr style={{ margin: '18px 0', border: 'none', borderTop: '1px solid var(--border, #e2e8f0)' }} />

        <h3 style={{ margin: '0 0 6px' }}>Reset recorded attendance (demo / year start)</h3>
        <p className="muted small" style={{ marginTop: 0 }}>
          Deletes recorded attendance marks and day registers in the chosen range
          so students no longer show as absent from earlier demo or trial entries.
          Leave dates empty to delete all recorded marks for the chosen scope.
        </p>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 180px' }}>
            <label htmlFor="rst-cls">Section</label>
            <select
              id="rst-cls"
              value={resetClassId}
              onChange={(e) => { setResetClassId(e.target.value); setConfirmResetAtt(false); }}
            >
              <option value="">All sections</option>
              {allClasses.map((c) => (
                <option key={c.classId} value={c.classId}>{c.displayName}</option>
              ))}
            </select>
          </div>
          <div style={{ flex: '1 1 150px' }}>
            <label htmlFor="rst-from">From date (optional)</label>
            <input
              id="rst-from"
              type="date"
              value={resetFrom}
              onChange={(e) => { setResetFrom(e.target.value); setConfirmResetAtt(false); }}
            />
          </div>
          <div style={{ flex: '1 1 150px' }}>
            <label htmlFor="rst-to">To date (optional)</label>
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
                    ? `Cleared ${deletedMarks} mark(s) and ${deletedSessions} day register(s).`
                    : 'No matching attendance marks were found.',
                );
              } catch {
                setResetAttErr('Could not reset attendance. Only an administrator can delete marks.');
              } finally {
                setResetAttBusy(false);
              }
            }}
          >
            {resetAttBusy
              ? 'Resetting…'
              : confirmResetAtt
                ? 'Confirm reset — delete matching marks'
                : 'Reset attendance'}
          </button>
          {confirmResetAtt && !resetAttBusy && (
            <button type="button" className="ghost" onClick={() => setConfirmResetAtt(false)}>
              Cancel
            </button>
          )}
        </div>
        {resetAttMsg && <p style={{ color: 'var(--accent)', marginTop: 8 }}>{resetAttMsg}</p>}
        {resetAttErr && <div className="err" style={{ marginTop: 8 }}>{resetAttErr}</div>}
      </div>

      <div className="card">
        <h2>Reading mark sheets</h2>
        <p className="muted small">
          A Gemini key lets the app read a photographed mark sheet. Without one,
          marks are typed in as before and nothing else changes. Make a key at{' '}
          <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">
            aistudio.google.com/apikey
          </a>.
        </p>
        <p className="muted small">
          The key is stored in this school's own database, where only an
          administrator or a teacher can reach it — never in the app's code,
          which is public. A photographed sheet is sent to Google to be read.
        </p>

        {keyOnFile ? (
          <p>
            Key on file: <code>{maskKey(keyOnFile)}</code>
            {model && <> · sheets are read by <code>{model}</code></>}
          </p>
        ) : (
          <p className="muted">No key yet. Mark sheets cannot be scanned.</p>
        )}

        <label htmlFor="gkey">{keyOnFile ? 'Replace the key' : 'Paste the key'}</label>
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
            {keyBusy ? 'Checking…' : 'Save and check the key'}
          </button>
          {keyOnFile && (
            <button className="ghost" onClick={forgetKey} disabled={keyBusy}>
              Remove the key
            </button>
          )}
        </div>

        {keyNote && <div style={{ marginTop: 10, color: 'var(--accent)' }}>{keyNote}</div>}
        {keyProblem && <div className="err">{keyProblem}</div>}
      </div>

      <div className="card">
        <h1>Start a new session</h1>
        <h2>Roll over to next academic year without wiping past records</h2>
        <p style={{ color: 'var(--muted)', fontSize: 14, marginTop: 0 }}>
          Keeps every past fee ledger, receipt, attendance log, exam mark, and
          tabulation sheet intact, while copying fee rates, creating next
          year&rsquo;s exams, and moving active classes up top-down.
        </p>
        <Link to="/setup/new-session">
          <button className="ghost">Start a new session…</button>
        </Link>
      </div>

      {/*
        Last on the page, and a link rather than a button that does it: the
        screen it opens counts what would go, insists on a backup, and makes
        the school's name be typed. Nothing here deletes anything.
      */}
      <div className="card">
        <h1>Start a new school</h1>
        <h2>Empties this school so another can be set up in it</h2>
        <p style={{ color: 'var(--muted)', fontSize: 14, marginTop: 0 }}>
          Clears the students, marks, attendance and money — everything, or just the
          records, keeping the classes and subjects. Your sign-in, the school&rsquo;s
          name and the Gemini key are kept either way, so you are not locked out.
          The next screen counts what would go and takes a backup first;{' '}
          <strong>nothing is deleted until you type the school&rsquo;s name</strong>.
        </p>
        <Link to="/setup/reset">
          <button className="ghost">Start a new school…</button>
        </Link>
      </div>

      {/* Which version is on screen. It is here because "I cannot see the
          change you deployed" has no answer without it — the page and the
          server can now be compared instead of guessed at. */}
      <div className="card">
        <h1>This version</h1>
        <div className="row">
          <span>Running on this screen</span>
          <span style={{ fontFamily: 'monospace' }}>{BUILD}</span>
        </div>
        <div className="row">
          <span>Published on the server</span>
          <span style={{ fontFamily: 'monospace' }}>
            {!checked ? 'checking…' : live ?? 'could not be read'}
          </span>
        </div>
        {isStale(BUILD, live) ? (
          <p style={{ marginBottom: 0 }}>
            <strong>This page is running an older version.</strong>{' '}
            <button onClick={() => window.location.reload()}>Reload now</button>
          </p>
        ) : checked && live !== null ? (
          <p style={{ color: 'var(--muted)', fontSize: 14, marginBottom: 0 }}>
            Up to date — this page is the version on the server.
          </p>
        ) : null}
      </div>
    </div>
  );
}
